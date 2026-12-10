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
from backup_crypto import MAGIC, password_bytes
from first_setup import execute as execute_setup
from setup_dialog import SetupDialog

PAYLOAD = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent)) / "api.tar.gz"


class Manager(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("PriveHub Server Manager 0.8")
        self.geometry("900x710")
        self.minsize(680, 570)
        self.remote = Remote()
        self.events = queue.Queue(maxsize=256)
        self.busy = False
        self.connected = False
        self.protocol("WM_DELETE_WINDOW", self.close_window)
        self.style = ttk.Style(self)
        self.style.configure("Title.TLabel", font=("TkDefaultFont", 19, "bold"))
        self.style.configure("Action.TButton", padding=8)
        self.columnconfigure(0, weight=1)
        self.rowconfigure(1, weight=1)
        self.rowconfigure(2, weight=1)
        head = ttk.Frame(self, padding=(20, 16))
        head.grid(row=0, column=0, sticky="ew")
        ttk.Label(head, text="PriveHub Server Manager", style="Title.TLabel").pack(anchor="w")
        ttk.Label(head, text="VPS privada · TEST · nenhuma porta pública adicional").pack(anchor="w")

        self.tabs = ttk.Notebook(self)
        self.tabs.grid(row=1, column=0, padx=20, sticky="nsew")
        connection = ttk.Frame(self.tabs, padding=12)
        self.overview = ttk.Frame(self.tabs, padding=12)
        data = ttk.Frame(self.tabs, padding=12)
        network = ttk.Frame(self.tabs, padding=12)
        maintenance = ttk.Frame(self.tabs, padding=12)
        for tab, label in [(connection, "Conexão"), (self.overview, "Servidor"),
                           (data, "Backups"), (network, "Rede e LiveKit"),
                           (maintenance, "Manutenção")]:
            self.tabs.add(tab, text=label)
            tab.columnconfigure(0, weight=1)
        conn = ttk.LabelFrame(connection, text="Conectar à VPS", padding=12)
        conn.grid(row=0, column=0, sticky="ew")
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

        self.buttons = []
        def group(parent, row, title, description, actions):
            frame = ttk.LabelFrame(parent, text=title, padding=10)
            frame.grid(row=row, column=0, sticky="ew", pady=(0, 8))
            ttk.Label(frame, text=description, wraplength=600).grid(
                row=0, column=0, columnspan=3, sticky="w", pady=(0, 6))
            for i in range(3):
                frame.columnconfigure(i, weight=1)
            for i, (label, fn) in enumerate(actions):
                btn = ttk.Button(frame, text=label, command=fn, style="Action.TButton")
                btn.grid(row=1 + i // 3, column=i % 3, sticky="ew", padx=3, pady=3)
                self.buttons.append(btn)
            return frame

        group(self.overview, 0, "Servidor", "Instale ou controle a API sem usar o terminal.", [
            ("Primeira instalação", self.first_setup), ("Instalar / reparar", self.install), ("Status", lambda: self.action("status")),
            ("Iniciar", lambda: self.action("start")), ("Parar", lambda: self.action("stop")),
            ("Reiniciar", lambda: self.action("restart")), ("Criar administrador", self.admin),
            ("Abrir painel", self.open_admin), ("Fechar painel", self.close_admin)])
        group(data, 0, "Backup e migração", "Salve seus dados com senha. Para restaurar, use uma VPS vazia compatível.", [
            ("Criar backup", self.backup), ("Restaurar backup", self.restore)])
        ttk.Label(data, text="Não é possível recuperar uma senha de backup perdida. Guarde-a separadamente.",
                  wraplength=600).grid(row=1, column=0, sticky="w")
        group(network, 0, "Domínio e HTTPS", "Gateway de teste restrito ao IPv4 autorizado. DNS e firewall permanecem sob seu controle.", [
            ("Configurar HTTPS", self.https), ("Desativar HTTPS", self.disable_https)])
        group(network, 1, "Chamadas e transmissões", "LiveKit de teste com domínio de mídia separado.", [
            ("Instalar LiveKit", self.livekit), ("Status LiveKit", lambda: self.livekit_action("status")),
            ("Desativar LiveKit", lambda: self.livekit_action("disable"))])
        group(maintenance, 0, "Versões da API", "Atualização compatível de código; faça backup antes de atualizar.", [
            ("Atualizar API", self.update_api), ("Voltar versão", self.rollback_api)])
        logs = group(maintenance, 1, "Diagnóstico e logs", "Consulte erros e verificações de dependências.", [
            ("Diagnóstico", lambda: self.action("doctor"))])
        self.service = ttk.Combobox(logs, values=SERVICES, state="readonly", width=14)
        self.service.set("identity")
        self.service.grid(row=2, column=0, sticky="ew", padx=3)
        btn = ttk.Button(logs, text="Ver logs", command=self.logs)
        btn.grid(row=2, column=1, sticky="ew", padx=3)
        self.buttons.append(btn)

        metrics = ttk.LabelFrame(self.overview, text="Recursos da VPS", padding=10)
        metrics.grid(row=1, column=0, sticky="ew")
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

        output = ttk.LabelFrame(self, text="Atividade", padding=8)
        output.grid(row=2, column=0, padx=20, pady=(8, 0), sticky="nsew")
        output.columnconfigure(0, weight=1)
        output.rowconfigure(0, weight=1)
        self.log = tk.Text(output, wrap="word", height=8, state="disabled", font=("Consolas", 10))
        self.log.grid(row=0, column=0, sticky="nsew")
        scroll = ttk.Scrollbar(output, command=self.log.yview)
        scroll.grid(row=0, column=1, sticky="ns")
        self.log.configure(yscrollcommand=scroll.set)
        self.setup_progress = tk.StringVar(value="")
        ttk.Label(self, textvariable=self.setup_progress, padding=(20, 2)).grid(row=3, column=0, sticky="w")
        self.status = tk.StringVar(value="Desconectado")
        ttk.Label(self, textvariable=self.status, padding=(20, 8)).grid(row=4, column=0, sticky="w")
        self.progress = ttk.Progressbar(self, mode="indeterminate")
        self.progress.grid(row=5, column=0, padx=20, pady=(0, 12), sticky="ew")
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
        self.setup_progress.set("")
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
            elif kind == "setup":
                index, total, name, state = value
                label = {"running": "Em andamento", "done": "Concluída", "failed": "Falhou"}[state]
                self.setup_progress.set(f"Etapa {index+1}/{total} · {name} · {label}")
                self.append(f"[{index+1}/{total}] {name}: {label}\n")
            elif kind == "metrics":
                self.show_metrics(value)
            elif kind == "browser":
                if not webbrowser.open(value):
                    self.append("Abra no navegador: " + value + "\n")
            else:
                success, change = value
                if change is not None:
                    self.connected = change if success else False
                    if self.connected:
                        self.tabs.select(self.overview)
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
        self.setup_progress.set("")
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
        if not messagebox.askyesno("Criar backup", "As APIs serão pausadas durante a cópia. Encerre lives e chamadas. O arquivo será criptografado com uma senha que você deverá guardar. Continuar?"):
            return
        password = simpledialog.askstring("Proteger backup", "Crie uma senha forte (mínimo de 12 bytes):", show="*", parent=self)
        if not password:
            return
        try:
            password_bytes(password)
        except ValueError as exc:
            messagebox.showerror("Senha", str(exc))
            return
        confirm = simpledialog.askstring("Proteger backup", "Confirme a senha do backup:", show="*", parent=self)
        if password != confirm:
            messagebox.showerror("Senha", "As senhas são diferentes.")
            return
        destination = filedialog.asksaveasfilename(title="Salvar backup criptografado",
            initialfile="privehub-" + datetime.now().strftime("%Y%m%d-%H%M%S") + ".phbackup",
            defaultextension=".phbackup", filetypes=[("Backup criptografado PriveHub", "*.phbackup")])
        if destination:
            self.submit("Criando backup criptografado", lambda emit: self.remote.backup(PAYLOAD, destination, emit, password))

    def restore(self):
        source = filedialog.askopenfilename(title="Escolher backup próprio e confiável",
            filetypes=[("Backup criptografado", "*.phbackup"), ("Backup antigo", "*.tar.gz")])
        if not source:
            return
        try:
            with open(source, "rb") as f:
                header = f.read(len(MAGIC))
        except OSError as exc:
            messagebox.showerror("Backup", str(exc))
            return
        password = None
        if header == MAGIC:
            password = simpledialog.askstring("Desbloquear backup", "Senha do backup:", show="*", parent=self)
            if not password:
                return
        elif header.startswith(b"\x1f\x8b"):
            if not messagebox.askyesno("Backup antigo", "Este arquivo gzip não é criptografado. Importe somente backups próprios e confiáveis. Continuar?"):
                return
        else:
            messagebox.showerror("Backup", "Formato desconhecido ou arquivo danificado.")
            return
        if messagebox.askyesno("Restaurar em VPS vazia", "Use somente uma VPS nova, já instalada com esta versão, sem criar administrador nem usar os serviços. A restauração verifica os dados existentes e recusa sobrescrita. Em falha parcial, a VPS ficará bloqueada. Continuar?"):
            self.submit("Restaurando backup", lambda emit: self.remote.restore(PAYLOAD, source, emit, password))

    def first_setup(self):
        dialog = SetupDialog(self, title="Assistente de primeira instalação")
        plan = dialog.result
        if plan is None:
            return
        if not messagebox.askyesno("Confirmar instalação", "O assistente instalará os componentes selecionados nesta VPS dedicada. Não será feita abertura geral ao público. Se uma etapa falhar, as próximas não serão executadas. Continuar?", parent=self):
            return
        self.submit("Assistente de instalação", lambda emit: execute_setup(
            self.remote, PAYLOAD, plan, emit,
            lambda *state: self.events.put(("setup", state))))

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
