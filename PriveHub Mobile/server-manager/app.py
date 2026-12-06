"""Desktop manager for a dedicated PriveHub test VPS."""
import queue
import sys
import threading
import webbrowser
from datetime import datetime
from pathlib import Path
import tkinter as tk
from tkinter import ttk, filedialog, messagebox, simpledialog

from remote import Remote, SERVICES

PAYLOAD = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent)) / "api.tar.gz"


class Manager(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("PriveHub Server Manager")
        self.geometry("920x820")
        self.minsize(720, 730)
        self.remote = Remote()
        self.events = queue.Queue(maxsize=256)
        self.busy = False
        self.connected = False
        self.protocol("WM_DELETE_WINDOW", self.close_window)
        self.style = ttk.Style(self)
        self.style.configure("Title.TLabel", font=("TkDefaultFont", 19, "bold"))
        self.style.configure("Action.TButton", padding=8)
        self.columnconfigure(0, weight=1)
        self.rowconfigure(4, weight=1)
        head = ttk.Frame(self, padding=(20, 16))
        head.grid(row=0, column=0, sticky="ew")
        ttk.Label(head, text="PriveHub Server Manager", style="Title.TLabel").pack(anchor="w")
        ttk.Label(head, text="VPS privada · TEST · nenhuma porta pública adicional").pack(anchor="w")

        conn = ttk.LabelFrame(self, text="1. Conectar à VPS", padding=12)
        conn.grid(row=1, column=0, padx=20, sticky="ew")
        conn.columnconfigure(1, weight=1)
        self.host = tk.StringVar()
        self.port = tk.StringVar(value="22")
        self.user = tk.StringVar(value="root")
        self.pin = tk.StringVar()
        self.password = tk.StringVar()
        self.key = tk.StringVar()
        self.passphrase = tk.StringVar()
        self.auth = tk.StringVar(value="password")
        self.inputs = []
        for row, (label, var, secret) in enumerate([
            ("IP ou domínio", self.host, False), ("Porta SSH", self.port, False),
            ("Usuário SSH", self.user, False), ("Impressão digital SHA256", self.pin, False),
        ]):
            ttk.Label(conn, text=label).grid(row=row, column=0, sticky="w", pady=3)
            field = ttk.Entry(conn, textvariable=var, show="*" if secret else "")
            field.grid(row=row, column=1, columnspan=2, sticky="ew", padx=(10, 0))
            self.inputs.append(field)
        ttk.Label(conn, text="Confirme a impressão digital com o provedor da VPS.").grid(
            row=4, column=1, columnspan=2, sticky="w", padx=(10, 0))
        auth = ttk.Frame(conn)
        auth.grid(row=5, column=1, sticky="w", padx=(10, 0))
        for label, value in [("Senha", "password"), ("Chave SSH", "key")]:
            radio = ttk.Radiobutton(auth, text=label, variable=self.auth, value=value, command=self.sync_auth)
            radio.pack(side="left")
            self.inputs.append(radio)
        self.pw_field = ttk.Entry(conn, textvariable=self.password, show="*")
        self.key_field = ttk.Entry(conn, textvariable=self.key)
        self.pass_field = ttk.Entry(conn, textvariable=self.passphrase, show="*")
        ttk.Label(conn, text="Senha SSH").grid(row=6, column=0, sticky="w")
        self.pw_field.grid(row=6, column=1, columnspan=2, sticky="ew", padx=(10, 0))
        ttk.Label(conn, text="Arquivo da chave").grid(row=7, column=0, sticky="w")
        self.key_field.grid(row=7, column=1, sticky="ew", padx=(10, 0))
        self.browse = ttk.Button(conn, text="Escolher", command=self.choose_key)
        self.browse.grid(row=7, column=2, padx=(6, 0))
        ttk.Label(conn, text="Senha da chave (se houver)").grid(row=8, column=0, sticky="w")
        self.pass_field.grid(row=8, column=1, columnspan=2, sticky="ew", padx=(10, 0))
        self.connect_btn = ttk.Button(conn, text="Conectar", command=self.connect)
        self.connect_btn.grid(row=9, column=1, sticky="e", pady=(8, 0))
        self.disconnect_btn = ttk.Button(conn, text="Desconectar", command=self.disconnect)
        self.disconnect_btn.grid(row=9, column=2, padx=(6, 0), pady=(8, 0))

        controls = ttk.LabelFrame(self, text="2. Instalar e gerenciar", padding=12)
        controls.grid(row=2, column=0, padx=20, pady=10, sticky="ew")
        self.buttons = []
        for i, (label, fn) in enumerate([
            ("Instalar / reparar", self.install), ("Criar administrador", self.admin),
            ("Status", lambda: self.action("status")), ("Iniciar", lambda: self.action("start")),
            ("Parar", lambda: self.action("stop")), ("Reiniciar", lambda: self.action("restart")),
            ("Diagnóstico", lambda: self.action("doctor")),
            ("Abrir painel", self.open_admin),
        ]):
            btn = ttk.Button(controls, text=label, command=fn, style="Action.TButton")
            btn.grid(row=i // 4, column=i % 4, sticky="ew", padx=3, pady=3)
            self.buttons.append(btn)
        for i in range(4):
            controls.columnconfigure(i, weight=1)
        self.service = ttk.Combobox(controls, values=SERVICES, state="readonly", width=14)
        self.service.set("identity")
        self.service.grid(row=2, column=0, sticky="ew")
        btn = ttk.Button(controls, text="Ver logs", command=self.logs)
        btn.grid(row=2, column=1, sticky="ew", padx=3)
        self.buttons.append(btn)
        btn = ttk.Button(controls, text="Fechar painel", command=self.close_admin)
        btn.grid(row=2, column=2, sticky="ew", padx=3)
        self.buttons.append(btn)
        for i, (label, fn) in enumerate([("Criar backup", self.backup), ("Restaurar backup", self.restore), ("Domínio / HTTPS", self.https), ("Desativar HTTPS", self.disable_https)]):
            btn = ttk.Button(controls, text=label, command=fn, style="Action.TButton")
            btn.grid(row=3, column=i, sticky="ew", padx=3, pady=3)
            self.buttons.append(btn)
        for i, (label, fn) in enumerate([("Instalar LiveKit", self.livekit),
                ("Status LiveKit", lambda: self.livekit_action("status")),
                ("Desativar LiveKit", lambda: self.livekit_action("disable"))]):
            btn = ttk.Button(controls, text=label, command=fn, style="Action.TButton")
            btn.grid(row=4, column=i, sticky="ew", padx=3, pady=3)
            self.buttons.append(btn)
        for i, (label, fn) in enumerate([("Atualizar API", self.update_api),
                ("Voltar versão", self.rollback_api)]):
            btn = ttk.Button(controls, text=label, command=fn, style="Action.TButton")
            btn.grid(row=5, column=i, sticky="ew", padx=3, pady=3)
            self.buttons.append(btn)
        ttk.Label(controls, text="HTTPS e sinalização LiveKit restritos a IP · ambiente TEST.").grid(
            row=6, column=0, columnspan=4, sticky="w", pady=(5, 0))

        metrics = ttk.LabelFrame(self, text="3. Recursos da VPS", padding=10)
        metrics.grid(row=3, column=0, padx=20, pady=(0, 10), sticky="ew")
        self.metric_vars = {}
        self.metric_labels = {}
        for i, (key, label) in enumerate([("cpu", "CPU"), ("ram", "Memória"), ("disk", "Disco /opt")]):
            col = ttk.Frame(metrics, padding=(5, 0))
            col.grid(row=0, column=i, sticky="ew")
            metrics.columnconfigure(i, weight=1)
            v = tk.DoubleVar(value=0)
            t = tk.StringVar(value=label + ": —")
            self.metric_vars[key] = v
            self.metric_labels[key] = t
            ttk.Label(col, textvariable=t).pack(anchor="w")
            ttk.Progressbar(col, variable=v, maximum=100).pack(fill="x", pady=3)
        self.metric_time = tk.StringVar(value="Nenhuma leitura")
        ttk.Label(metrics, textvariable=self.metric_time).grid(row=1, column=0, columnspan=2, sticky="w")
        btn = ttk.Button(metrics, text="Atualizar recursos", command=self.metrics)
        btn.grid(row=1, column=2, sticky="e")
        self.buttons.append(btn)

        output = ttk.LabelFrame(self, text="4. Atividade", padding=8)
        output.grid(row=4, column=0, padx=20, sticky="nsew")
        output.columnconfigure(0, weight=1)
        output.rowconfigure(0, weight=1)
        self.log = tk.Text(output, wrap="word", height=8, state="disabled", font=("Consolas", 10))
        self.log.grid(row=0, column=0, sticky="nsew")
        scroll = ttk.Scrollbar(output, command=self.log.yview)
        scroll.grid(row=0, column=1, sticky="ns")
        self.log.configure(yscrollcommand=scroll.set)
        self.status = tk.StringVar(value="Desconectado")
        ttk.Label(self, textvariable=self.status, padding=(20, 8)).grid(row=5, column=0, sticky="w")
        self.progress = ttk.Progressbar(self, mode="indeterminate")
        self.progress.grid(row=6, column=0, padx=20, pady=(0, 12), sticky="ew")
        self.sync_controls()
        self.after(75, self.poll)

    def sync_auth(self):
        editable = not self.busy and not self.connected
        password = self.auth.get() == "password"
        self.pw_field.configure(state="normal" if editable and password else "disabled")
        for w in (self.key_field, self.pass_field, self.browse):
            w.configure(state="normal" if editable and not password else "disabled")

    def sync_controls(self):
        self.connect_btn.configure(state="normal" if not self.busy and not self.connected else "disabled")
        self.disconnect_btn.configure(state="normal" if not self.busy and self.connected else "disabled")
        for w in self.inputs:
            w.configure(state="normal" if not self.busy and not self.connected else "disabled")
        for w in self.buttons:
            w.configure(state="normal" if self.connected and not self.busy else "disabled")
        self.sync_auth()

    def choose_key(self):
        p = filedialog.askopenfilename(title="Selecionar chave privada SSH")
        if p:
            self.key.set(p)

    def append(self, value):
        self.log.configure(state="normal")
        self.log.insert("end", value)
        if int(self.log.index("end-1c").split(".")[0]) > 2500:
            self.log.delete("1.0", "500.0")
        # Bound even a single very long output line.
        count = self.log.count("1.0", "end", "chars")
        if count and count[0] > 300000:
            self.log.delete("1.0", "end-200000c")
        self.log.see("end")
        self.log.configure(state="disabled")

    def submit(self, label, work, connected_after=None):
        if self.busy:
            return
        self.busy = True
        self.status.set(label)
        self.progress.start(12)
        self.sync_controls()
        self.append("\n--- " + label + " ---\n")
        def execute():
            try:
                work(lambda s: self.events.put(("output", s)))
                self.events.put(("done", (True, connected_after)))
            except Exception as exc:
                self.events.put(("output", "\nErro: " + str(exc) + "\n"))
                self.events.put(("done", (False, connected_after)))
        threading.Thread(target=execute, daemon=True).start()

    def poll(self):
        for _ in range(100):
            try:
                kind, value = self.events.get_nowait()
            except queue.Empty:
                break
            if kind == "output":
                self.append(value)
            elif kind == "metrics":
                self.show_metrics(value)
            elif kind == "browser":
                if not webbrowser.open(value):
                    self.append("Abra no navegador: " + value + "\n")
            else:
                success, change = value
                if change is not None:
                    self.connected = change if success else False
                self.busy = False
                self.progress.stop()
                self.status.set(("Concluído" if success else "Falha") + (" · conectado" if self.connected else " · desconectado"))
                self.sync_controls()
        self.after(75, self.poll)

    def connect(self):
        host, port, user, pin = (x.get().strip() for x in (self.host, self.port, self.user, self.pin))
        pw = self.password.get() if self.auth.get() == "password" else None
        key = self.key.get() if self.auth.get() == "key" else None
        phrase = self.passphrase.get() if key else None
        if not pw and not key:
            messagebox.showerror("Conexão", "Informe a senha ou selecione a chave SSH.")
            return
        self.password.set("")
        self.passphrase.set("")
        self.submit("Conectando por SSH", lambda emit: self.remote.connect(host, port, user, pin, pw, key, phrase), True)

    def disconnect(self):
        self.remote.close()
        self.connected = False
        self.status.set("Desconectado")
        self.clear_metrics()
        self.sync_controls()

    def clear_metrics(self):
        for key, label in [("cpu", "CPU"), ("ram", "Memória"), ("disk", "Disco /opt")]:
            self.metric_vars[key].set(0)
            self.metric_labels[key].set(label + ": —")
        self.metric_time.set("Nenhuma leitura")

    def show_metrics(self, data):
        for key in self.metric_vars:
            self.metric_vars[key].set(min(100, data[key]))
        self.metric_labels["cpu"].set(f"CPU: {data['cpu']:.1f}%")
        self.metric_labels["ram"].set(f"RAM: {data['ram']:.1f}% · {data['ram_used_kib']/1048576:.1f}/{data['ram_total_kib']/1048576:.1f} GiB")
        self.metric_labels["disk"].set(f"Disco: {data['disk']}% · {data['disk_free_kib']/1048576:.1f} GiB livres")
        self.metric_time.set("Leitura: " + datetime.now().strftime("%H:%M:%S") + " (horário local)")

    def metrics(self):
        self.clear_metrics()
        self.submit("Consultando recursos", lambda emit: self.events.put(("metrics", self.remote.metrics())))

    def open_admin(self):
        if not messagebox.askyesno("Painel administrativo", "Abrir o painel desta VPS no navegador? Saia da conta e feche o painel antes de trocar de servidor."):
            return
        def work(emit):
            url = self.remote.open_admin()
            emit("Túnel privado ativo enquanto conectado. " + url + "\n")
            self.events.put(("browser", url))
        self.submit("Abrindo painel privado", work)

    def close_admin(self):
        self.submit("Fechando painel privado", lambda emit: self.remote.close_admin())

    def https(self):
        domain = simpledialog.askstring("Domínio HTTPS", "Domínio da API (ex.: api.seudominio.com):", parent=self)
        if not domain:
            return
        email = simpledialog.askstring("Certificado", "E-mail para Let's Encrypt:", parent=self)
        if not email:
            return
        address = simpledialog.askstring("Acesso de teste", "Seu IPv4 público autorizado (um único IP):", parent=self)
        if not address:
            return
        if messagebox.askyesno("Configurar HTTPS de teste", "Confirme que o DNS A aponta para a VPS, que as portas 80 e 443 estão acessíveis e que não há outro site no Nginx. O certificado usa Let's Encrypt; o Gateway só aceitará seu IP. Continuar?"):
            self.submit("Configurando domínio HTTPS", lambda emit: self.remote.https(
                PAYLOAD, domain.strip(), email.strip(), address.strip(), emit))

    def disable_https(self):
        if messagebox.askyesno("Desativar HTTPS", "Bloquear o acesso externo ao Gateway? A API privada continua ativa."):
            self.submit("Desativando HTTPS", lambda emit: self.remote.disable_https(PAYLOAD, emit))

    def livekit(self):
        domain = simpledialog.askstring("LiveKit", "Subdomínio de mídia (ex.: live.seudominio.com):", parent=self)
        if not domain:
            return
        address = simpledialog.askstring("LiveKit", "IPv4 público da VPS (não o IP do seu PC):", parent=self)
        if not address:
            return
        if messagebox.askyesno("Instalar LiveKit", "Configure HTTPS primeiro. Aponte o DNS A para a VPS, permita TCP 7881 e UDP 7882 apenas do IP de teste no firewall. Encerre lives/chamadas antes de continuar. Instalar?"):
            self.submit("Instalando LiveKit", lambda emit: self.remote.livekit(
                PAYLOAD, "enable", emit, domain.strip(), address.strip()))

    def livekit_action(self, action):
        if action == "disable" and not messagebox.askyesno("Desativar LiveKit", "Lives e chamadas ficarão indisponíveis. Continuar?"):
            return
        self.submit("LiveKit: " + action, lambda emit: self.remote.livekit(PAYLOAD, action, emit))

    def update_api(self):
        if messagebox.askyesno("Atualizar API", "Use primeiro Criar backup. A versão incluída neste aplicativo será testada antes de substituir o código. Encerre lives e chamadas. A atualização exige esquemas SQL e configurações compatíveis, e causa uma breve parada. Continuar?"):
            self.submit("Atualizando API", lambda emit: self.remote.update(PAYLOAD, emit))

    def rollback_api(self):
        if messagebox.askyesno("Voltar versão", "Restaurar código e dependências anteriores, ou recuperar atualização interrompida? Os bancos e mídias NÃO voltarão no tempo. Encerre lives e chamadas. Continuar?"):
            self.submit("Recuperando versão anterior", lambda emit: self.remote.rollback(PAYLOAD, emit))

    def backup(self):
        if not messagebox.askyesno("Criar backup", "As APIs serão pausadas durante a cópia. Encerre lives e chamadas. O arquivo NÃO é criptografado e contém dados privados. Deseja continuar?"):
            return
        destination = filedialog.asksaveasfilename(title="Salvar backup privado",
            initialfile="privehub-" + datetime.now().strftime("%Y%m%d-%H%M%S") + ".tar.gz",
            defaultextension=".tar.gz", filetypes=[("Backup PriveHub", "*.tar.gz")])
        if destination:
            self.submit("Criando backup", lambda emit: self.remote.backup(PAYLOAD, destination, emit))

    def restore(self):
        source = filedialog.askopenfilename(title="Escolher backup próprio e confiável",
            filetypes=[("Backup PriveHub", "*.tar.gz")])
        if not source:
            return
        if messagebox.askyesno("Restaurar em VPS vazia", "Use somente uma VPS nova, já instalada com esta versão, sem criar administrador nem usar os serviços. A restauração verifica os dados existentes e recusa sobrescrita. Em falha parcial, a VPS ficará bloqueada. Continuar?"):
            self.submit("Restaurando backup", lambda emit: self.remote.restore(PAYLOAD, source, emit))

    def install(self):
        if messagebox.askyesno("Instalação", "Instalar a API de TESTE nesta VPS dedicada? Serão instalados Node.js e MariaDB. Não será aberta nenhuma porta pública da API."):
            self.submit("Instalando servidor", lambda emit: self.remote.install(PAYLOAD, emit))

    def action(self, name):
        if name in ("stop", "restart") and not messagebox.askyesno("Confirmar", "Esta operação interrompe os serviços. Continuar?"):
            return
        self.submit("Operação: " + name, lambda emit: self.remote.action(name, emit))

    def logs(self):
        service = self.service.get()
        self.submit("Logs: " + service, lambda emit: self.remote.logs(service, emit))

    def admin(self):
        email = simpledialog.askstring("Administrador", "E-mail administrativo:", parent=self)
        if not email:
            return
        password = simpledialog.askstring("Administrador", "Senha (12–128 bytes):", show="*", parent=self)
        if not password:
            return
        confirm = simpledialog.askstring("Administrador", "Confirme a senha:", show="*", parent=self)
        if password != confirm:
            messagebox.showerror("Administrador", "As senhas são diferentes.")
            return
        self.submit("Criando administrador", lambda emit: self.remote.create_admin(email.strip(), password, emit))

    def close_window(self):
        if self.busy and not messagebox.askyesno("Operação em andamento", "Fechar pode interromper a operação na VPS. Confira o servidor antes de tentar novamente. Fechar mesmo assim?"):
            return
        self.remote.close()
        self.destroy()


if __name__ == "__main__":
    Manager().mainloop()
