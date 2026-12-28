from __future__ import annotations

import shutil
import subprocess
from typing import Any, Optional

import psutil


def collect_gpu_metrics() -> Optional[dict[str, Any]]:
    if shutil.which("nvidia-smi") is None:
        return None
    try:
        out = subprocess.check_output(
            [
                "nvidia-smi",
                "--query-gpu=name,utilization.gpu,memory.used,memory.total",
                "--format=csv,noheader,nounits",
            ],
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=1.5,
        ).strip()
        if not out:
            return None
        first_line = out.splitlines()[0]
        parts = [p.strip() for p in first_line.split(",")]
        if len(parts) < 4:
            return None
        return {
            "name": parts[0],
            "gpu_percent": float(parts[1]),
            "vram_used_mb": float(parts[2]),
            "vram_total_mb": float(parts[3]),
        }
    except Exception:
        return None


def collect_host_metrics() -> dict[str, Any]:
    vm = psutil.virtual_memory()
    cpu = psutil.cpu_percent(interval=None)
    gpu = collect_gpu_metrics()
    net = psutil.net_io_counters()
    return {
        "cpu_percent": round(float(cpu), 1),
        "ram_percent": round(float(vm.percent), 1),
        "ram_mb": round(float(vm.used) / (1024 * 1024), 1),
        "ram_total_mb": round(float(vm.total) / (1024 * 1024), 1),
        "gpu_percent": gpu["gpu_percent"] if gpu else None,
        "gpu": gpu,
        "net_bytes_sent": int(net.bytes_sent),
        "net_bytes_recv": int(net.bytes_recv),
    }
