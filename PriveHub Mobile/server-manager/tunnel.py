"""Bounded loopback-only forwarding to the fixed private Admin endpoint."""
import socket
import socketserver
import threading

ADMIN_PORT = 8090
ADMIN_URL = "http://127.0.0.1:8090"


class _Forwarder(socketserver.ThreadingTCPServer):
    # No address reuse: never silently share the admin port with another listener.
    allow_reuse_address = False
    daemon_threads = True
    block_on_close = False

    def __init__(self, transport):
        self.transport = transport
        self.stopping = threading.Event()
        self.slots = threading.BoundedSemaphore(16)
        super().__init__(("127.0.0.1", ADMIN_PORT), _Handler)

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except BaseException:
            self.slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()


class _Handler(socketserver.BaseRequestHandler):
    def handle(self):
        channel = None
        done = threading.Event()
        try:
            if self.server.stopping.is_set():
                return
            channel = self.server.transport.open_channel(
                "direct-tcpip", ("127.0.0.1", ADMIN_PORT), self.client_address, timeout=8
            )
            if channel is None:
                return
            self.request.settimeout(1)
            channel.settimeout(1)
            def pump(source, target):
                try:
                    while not done.is_set() and not self.server.stopping.is_set():
                        try:
                            chunk = source.recv(32768)
                        except (socket.timeout, TimeoutError):
                            continue
                        if not chunk:
                            if target is channel:
                                channel.shutdown_write()
                            else:
                                target.shutdown(socket.SHUT_WR)
                            return
                        target.sendall(chunk)
                except Exception:
                    done.set()
            thread = threading.Thread(target=pump, args=(self.request, channel), daemon=True)
            thread.start()
            pump(channel, self.request)
            # Half-closes are allowed, but don't retain a disconnected browser forever.
            thread.join(timeout=2)
        except Exception:
            pass
        finally:
            done.set()
            if channel is not None:
                channel.close()


class AdminTunnel:
    def __init__(self, transport):
        if not transport.is_active():
            raise RuntimeError("Conexão SSH indisponível.")
        # Verify SSH forwarding is allowed and the remote Admin is listening.
        probe = transport.open_channel("direct-tcpip", ("127.0.0.1", ADMIN_PORT),
                                       ("127.0.0.1", 0), timeout=8)
        if probe is None:
            raise RuntimeError("Painel administrativo indisponível.")
        probe.close()
        try:
            self.server = _Forwarder(transport)
        except OSError as exc:
            raise RuntimeError("Porta local 8090 ocupada. Feche o outro painel antes de tentar novamente.") from exc
        self.thread = threading.Thread(target=self.server.serve_forever,
                                       kwargs={"poll_interval": 0.2}, daemon=True)
        self.thread.start()

    def close(self):
        self.server.stopping.set()
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=1)
