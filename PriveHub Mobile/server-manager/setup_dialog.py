"""One guided setup dialog; no SSH or filesystem operations on the UI thread."""
import tkinter as tk
from tkinter import ttk, simpledialog, messagebox
from first_setup import SetupPlan


class SetupDialog(simpledialog.Dialog):
    def body(self, master):
        self.purpose = tk.StringVar(master, "fresh")
        self.network = tk.StringVar(master, "private")
        self.confirmed = tk.BooleanVar(master, False)
        self.fields = {k: tk.StringVar(master) for k in (
            "admin_email", "password", "confirm", "api_domain", "cert_email",
            "allowed_ip", "media_domain", "vps_ip")}
        master.columnconfigure(1, weight=1)
        ttk.Label(master, text="Preparar a VPS", font=("TkDefaultFont", 15, "bold")).grid(
            row=0, column=0, columnspan=2, sticky="w", pady=(0, 8))
        ttk.Label(master, text="Escolha a finalidade. O modo privado não precisa de domínio.",
                  wraplength=540).grid(row=1, column=0, columnspan=2, sticky="w")
        for row, text, value in [(2, "Nova instalação com administrador", "fresh"),
                                 (3, "Destino de migração (sem administrador)", "migration")]:
            ttk.Radiobutton(master, text=text, value=value, variable=self.purpose,
                            command=self.sync).grid(row=row, column=0, columnspan=2, sticky="w")
        self.widgets = {}
        def entry(row, label, name, secret=False):
            ttk.Label(master, text=label).grid(row=row, column=0, sticky="w", pady=2)
            widget = ttk.Entry(master, textvariable=self.fields[name], width=36, show="*" if secret else "")
            widget.grid(row=row, column=1, sticky="ew", padx=(8, 0))
            self.widgets[name] = widget
        entry(4, "E-mail administrativo", "admin_email")
        entry(5, "Senha administrativa", "password", True)
        entry(6, "Confirmar senha", "confirm", True)
        ttk.Separator(master).grid(row=7, column=0, columnspan=2, sticky="ew", pady=8)
        self.radios = []
        for row, text, value in [(8, "Somente API privada (recomendado)", "private"),
                                 (9, "API HTTPS de teste", "https"),
                                 (10, "API HTTPS + LiveKit de teste", "livekit")]:
            radio = ttk.Radiobutton(master, text=text, value=value, variable=self.network, command=self.sync)
            radio.grid(row=row, column=0, columnspan=2, sticky="w")
            self.radios.append(radio)
        entry(11, "Domínio API", "api_domain")
        entry(12, "E-mail Let's Encrypt", "cert_email")
        entry(13, "IPv4 público do PC de teste", "allowed_ip")
        entry(14, "Domínio LiveKit", "media_domain")
        entry(15, "IPv4 público da VPS", "vps_ip")
        self.dns_check = ttk.Checkbutton(master, text="DNS e firewall configurados para o modo escolhido",
                                         variable=self.confirmed)
        self.dns_check.grid(row=16, column=0, columnspan=2, sticky="w", pady=(6, 0))
        ttk.Label(master, text="HTTPS: registros A e TCP 80/443. LiveKit: também TCP 7881 e UDP 7882 somente do IP autorizado. Use VPS dedicada, sem CDN ou outros sites. Apenas TEST.",
                  wraplength=540).grid(row=17, column=0, columnspan=2, sticky="w", pady=(4, 0))
        self.sync()
        return self.widgets["admin_email"]

    def sync(self):
        fresh = self.purpose.get() == "fresh"
        if not fresh:
            self.network.set("private")
        network = self.network.get()
        for name in ("admin_email", "password", "confirm"):
            self.widgets[name].configure(state="normal" if fresh else "disabled")
        for radio in self.radios:
            radio.configure(state="normal" if fresh else "disabled")
        for name in ("api_domain", "cert_email", "allowed_ip"):
            self.widgets[name].configure(state="normal" if network != "private" else "disabled")
        for name in ("media_domain", "vps_ip"):
            self.widgets[name].configure(state="normal" if network == "livekit" else "disabled")
        self.dns_check.configure(state="normal" if network != "private" else "disabled")
        self.confirmed.set(False)

    def validate(self):
        data = {k: v.get() for k, v in self.fields.items()}
        purpose, network = self.purpose.get(), self.network.get()
        if purpose == "fresh" and data["password"] != data["confirm"]:
            messagebox.showerror("Instalação", "As senhas são diferentes.", parent=self)
            return False
        try:
            self.plan = SetupPlan(
                purpose=purpose, admin_email=data["admin_email"] if purpose == "fresh" else "",
                password=data["password"] if purpose == "fresh" else "", network=network,
                api_domain=data["api_domain"], cert_email=data["cert_email"], allowed_ip=data["allowed_ip"],
                media_domain=data["media_domain"], vps_ip=data["vps_ip"], confirmed=self.confirmed.get()
            ).validate()
        except ValueError as exc:
            messagebox.showerror("Instalação", str(exc), parent=self)
            return False
        return True

    def apply(self):
        self.result = self.plan
        self.plan = None
        for name in ("password", "confirm"):
            self.fields[name].set("")
