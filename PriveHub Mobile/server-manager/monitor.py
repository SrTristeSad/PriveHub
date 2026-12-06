"""Read-only Linux VPS resource snapshots, independent of PriveHub installation."""
import re

# CPU samples one second apart; disk is the filesystem holding /opt (or /).
COMMAND = r"""export LC_ALL=C
head -n 1 /proc/stat
sleep 1
head -n 1 /proc/stat
grep -E '^(MemTotal|MemAvailable):' /proc/meminfo
df -Pk /opt | tail -n 1
"""


def parse_metrics(output):
    lines = output.strip().splitlines()
    if len(lines) != 5 or not all(x.startswith("cpu ") for x in lines[:2]):
        raise ValueError("Resposta de monitoramento inválida.")

    def sample(line):
        values = [int(x) for x in line.split()[1:]]
        if len(values) < 8 or min(values) < 0:
            raise ValueError("Contadores de CPU inválidos.")
        return values[:8]  # guest already included in user/nice

    a, b = map(sample, lines[:2])
    delta = [y - x for x, y in zip(a, b)]
    total = sum(delta)
    if total <= 0 or min(delta) < 0:
        raise ValueError("Amostra de CPU inválida.")
    cpu = 100 * (total - delta[3] - delta[4]) / total
    mem = {}
    for line in lines[2:4]:
        m = re.fullmatch(r"(MemTotal|MemAvailable):\s+(\d+)\s+kB", line)
        if not m:
            raise ValueError("Amostra de memória inválida.")
        mem[m[1]] = int(m[2])
    total_ram, available = mem.get("MemTotal", 0), mem.get("MemAvailable", -1)
    if not 0 <= available <= total_ram or total_ram == 0:
        raise ValueError("Amostra de memória inválida.")
    disk = lines[4].split()
    if len(disk) < 6 or not re.fullmatch(r"\d+%", disk[4]):
        raise ValueError("Amostra de disco inválida.")
    size, used, free = map(int, disk[1:4])
    if size <= 0 or min(used, free) < 0:
        raise ValueError("Amostra de disco inválida.")
    return {"cpu": round(cpu, 1), "ram": round(100 * (total_ram-available)/total_ram, 1),
            "ram_total_kib": total_ram, "ram_used_kib": total_ram-available,
            "disk": int(disk[4][:-1]), "disk_total_kib": size, "disk_free_kib": free}
