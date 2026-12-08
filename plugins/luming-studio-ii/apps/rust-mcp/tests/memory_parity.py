import argparse
import ctypes
import hashlib
import json
import os
import platform
import selectors
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from pathlib import Path

ACTOR = "studio-native-memory-benchmark"
TITLE = "Studio MCP memory comparison"


class Rusage(ctypes.Structure):
    _fields_ = [("uuid", ctypes.c_uint8 * 16)] + [
        (field, ctypes.c_uint64)
        for field in (
            "user_time system_time pkg_idle_wkups interrupt_wkups pageins wired_size "
            "resident_size phys_footprint proc_start_abstime proc_exit_abstime "
            "child_user_time child_system_time child_pkg_idle_wkups child_interrupt_wkups "
            "child_pageins child_elapsed_abstime diskio_bytesread diskio_byteswritten"
        ).split()
    ]


def measure(pid):
    proc = ctypes.CDLL("/usr/lib/libproc.dylib", use_errno=True)
    proc.proc_pid_rusage.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_void_p]
    proc.proc_pid_rusage.restype = ctypes.c_int
    usage = Rusage()
    if proc.proc_pid_rusage(pid, 2, ctypes.byref(usage)) != 0:
        code = ctypes.get_errno()
        raise OSError(code, os.strerror(code), pid)

    return usage.phys_footprint, usage.proc_start_abstime


class Package:
    def __init__(self, directory):
        self.root = directory.resolve(strict=True)
        self.runtime = self.root / "runtime"
        manifest = json.loads((self.root / "mcp.json").read_text())
        entry = manifest["mcpServers"]["luming-studio-ii"]
        assert entry["type"] == "stdio"
        absolute = str(self.root)
        self.command = [value.replace("${PLUGIN_ROOT}", absolute) for value in [
            entry["command"], *entry.get("args", [])
        ]]
        self.cwd = entry.get("cwd", "${PLUGIN_ROOT}").replace("${PLUGIN_ROOT}", absolute)
        self.version = json.loads((self.root / "plugin.json").read_text())["version"]
        host_arch = {"aarch64": "arm64", "x86_64": "x64"}.get(platform.machine(), platform.machine())
        self.native = self.runtime / "native" / f"darwin-{host_arch}" / "studio-mcp"

    def fingerprint(self):
        return {
            "version": self.version,
            "appHtml": file_summary(self.runtime / "app.html"),
            "backend": file_summary(self.runtime / "backend.mjs"),
            "entry": file_summary(self.entry_path()),
            "nativeEntry": file_summary(self.native) if self.native.exists() else None,
        }

    def entry_path(self):
        command = Path(self.command[0])
        if command.name == "node":
            return Path(self.command[1])
        return command


def file_summary(file):
    return {"bytes": file.stat().st_size, "sha256": hashlib.sha256(file.read_bytes()).hexdigest()}


class Client:
    def __init__(self, package, root):
        self.package = package
        self.request_id = 0
        self.buffer = bytearray()
        self.stderr = tempfile.TemporaryFile()
        env = {
            name: value
            for name, value in os.environ.items()
            if not name.startswith("LUMING_STUDIO_II_") and name != "NODE_OPTIONS"
        }
        env["LUMING_STUDIO_II_ACTOR"] = ACTOR
        try:
            self.process = subprocess.Popen(
                [*package.command, "--data-root", str(root)],
                cwd=package.cwd,
                env=env,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=self.stderr,
                bufsize=0,
            )
        except BaseException:
            self.stderr.close()
            raise

    def __enter__(self):
        return self

    def __exit__(self, kind, _error, _traceback):
        try:
            self.process.stdin.close()
            try:
                self.process.wait(timeout=6)
            except subprocess.TimeoutExpired:
                self.process.terminate()
                try:
                    self.process.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    self.process.kill()
                    self.process.wait(timeout=3)
            if kind is None and self.process.returncode != 0:
                self.stderr.seek(0)
                diagnostic = self.stderr.read(4096).decode(errors="replace")
                raise RuntimeError(f"MCP process exit {self.process.returncode}\n{diagnostic}")
            if kind is not None:
                self.stderr.seek(0)
                diagnostic = self.stderr.read(4096).decode(errors="replace")
                if diagnostic:
                    print(diagnostic, file=sys.stderr)
        finally:
            self.process.stdout.close()
            self.stderr.close()

    def send(self, method, params, notification=False):
        request = {"jsonrpc": "2.0", "method": method, "params": params}
        if not notification:
            self.request_id += 1
            request["id"] = self.request_id
        self.process.stdin.write(json.dumps(request).encode() + b"\n")
        if notification:
            return None
        deadline = time.monotonic() + 30
        with selectors.DefaultSelector() as selector:
            selector.register(self.process.stdout, selectors.EVENT_READ)
            while time.monotonic() < deadline:
                if b"\n" in self.buffer:
                    line, _, self.buffer = self.buffer.partition(b"\n")
                    response = json.loads(line)
                    if response.get("id") != self.request_id:
                        continue
                    assert "result" in response, response
                    return response["result"]
                if not selector.select(max(0, deadline - time.monotonic())):
                    break
                chunk = os.read(self.process.stdout.fileno(), 65536)
                if not chunk:
                    raise RuntimeError(f"MCP terminated while handling {method}")
                self.buffer.extend(chunk)

        raise TimeoutError(f"No MCP reply to {method}")

    def initialize(self):
        result = self.send("initialize", {
            "protocolVersion": "2025-11-25",
            "capabilities": {},
            "clientInfo": {"name": ACTOR, "version": "1.0.0"},
        })
        assert result["protocolVersion"] == "2025-11-25"
        assert result["serverInfo"]["name"] == "luming-studio-ii"
        assert result["serverInfo"]["version"] == self.package.version, result["serverInfo"]
        assert "tools" in result["capabilities"]
        self.send("notifications/initialized", {}, notification=True)

    def prepare_panel(self):
        tools = self.send("tools/list", {})["tools"]
        catalog = self.send("resources/list", {})["resources"]
        assert len(catalog) == 1
        contents = self.send("resources/read", {"uri": catalog[0]["uri"]})["contents"]
        assert len(contents) == 1
        html = contents[0].pop("text").encode()
        metadata = json.dumps([catalog, contents], sort_keys=True).encode()
        return tools, hashlib.sha256(html).hexdigest(), hashlib.sha256(metadata).hexdigest()

    def call(self, name, arguments):
        reply = self.send("tools/call", {"name": name, "arguments": arguments})
        assert not reply.get("isError"), (name, reply)
        structured = reply["structuredContent"]
        assert structured.get("ok") is True, (name, structured)
        return structured["data"]


def backend_identity(root, package):
    record = json.loads((root / "service.json").read_bytes())
    assert record["actorId"] == ACTOR
    pid = record["pid"]
    assert backend_command(pid, package), f"PID {pid} did not run the expected backend"
    return pid, measure(pid)[1]


def backend_command(pid, package):
    proc = subprocess.run(
        ["/bin/ps", "-p", str(pid), "-o", "command="],
        capture_output=True,
        text=True,
        check=False,
    )
    return proc.returncode == 0 and str(package.runtime / "backend.mjs") in proc.stdout


def stop_backend(root, package):
    if not (root / "service.json").exists():
        return
    record = json.loads((root / "service.json").read_bytes())
    assert record["actorId"] == ACTOR
    pid = record["pid"]
    if not backend_command(pid, package):
        return
    identity = measure(pid)[1]
    os.kill(pid, signal.SIGTERM)
    deadline = time.monotonic() + 4
    while time.monotonic() < deadline:
        if not backend_command(pid, package):
            return
        time.sleep(0.05)
    if backend_command(pid, package) and measure(pid)[1] == identity:
        os.kill(pid, signal.SIGKILL)


def process_binary(pid):
    return subprocess.check_output(
        ["/bin/ps", "-p", str(pid), "-o", "comm="], text=True
    ).strip()


def samples(pid, clients):
    results = []
    for index in range(5):
        if index:
            time.sleep(0.25)
        backend = measure(pid)[0]
        entries = [measure(client.process.pid)[0] for client in clients]
        results.append({"backend": backend, "entries": entries, "total": backend + sum(entries)})
    return results


def observations(clients, expected):
    for client in clients:
        result = client.call("artifact_list", {})
        assert result == expected, (result, expected)


def scenario(package, mode, count, number, idle_seconds, workload):
    with tempfile.TemporaryDirectory(prefix="studio-native-memory-") as directory, ExitStack() as cleanup:
        root = Path(directory)
        cleanup.callback(stop_backend, root, package)
        with Client(package, root) as seeder:
            seeder.initialize()
            tools, html, panel_metadata = seeder.prepare_panel()
            assert len(tools) == 21
            assert html == package.fingerprint()["appHtml"]["sha256"]
            seeder.call("artifact_manage", {"action": "create", "commandId": "seed", "title": TITLE})
            expected = seeder.call("artifact_list", {})
        assert [item["title"] for item in expected["artifacts"]] == [TITLE]
        backend_pid, started = backend_identity(root, package)
        clients = [cleanup.enter_context(Client(package, root)) for _ in range(count)]
        for client in clients:
            client.initialize()
            assert client.prepare_panel() == (tools, html, panel_metadata)
            program = Path(process_binary(client.process.pid))
            if mode == "rust":
                assert program.resolve() == package.native.resolve(), (program, package.native)
            else:
                assert program.name == "node", program
        observations(clients, expected)
        assert backend_identity(root, package) == (backend_pid, started)
        time.sleep(idle_seconds)
        idle = samples(backend_pid, clients)
        for _ in range(workload):
            observations(clients, expected)
        assert backend_identity(root, package) == (backend_pid, started)
        warm = samples(backend_pid, clients)
        print(f"{mode} {count} entries run {number} idle {idle_seconds}s", file=sys.stderr, flush=True)
        return {
            "implementation": mode,
            "run": number,
            "entryCount": count,
            "idleSeconds": idle_seconds,
            "verifiedCatalogCalls": (workload + 1) * count,
            "backendPid": backend_pid,
            "entryPids": [client.process.pid for client in clients],
            "tools": sorted(tools, key=lambda tool: tool["name"]),
            "panelMetadataSHA256": panel_metadata,
            "idle": idle,
            "postReads": warm,
        }


def live_sample(package):
    proc = subprocess.run(["ps", "-axo", "pid=,args="], text=True, check=True, capture_output=True)
    entry = str(package.entry_path())
    backend = str(package.runtime / "backend.mjs")
    rows = []
    for line in proc.stdout.splitlines():
        pid, _, args = line.strip().partition(" ")
        if not pid.isdecimal():
            continue
        args = args.strip()
        command = args.partition(" ")[0]
        if command.rsplit("/", 1)[-1] == "node" and args.partition(" ")[2] == entry:
            role = "entry"
        elif args == entry:
            role = "entry"
        elif command.rsplit("/", 1)[-1] == "node" and args.partition(" ")[2] == backend:
            role = "backend"
        else:
            continue
        try:
            rows.append({"pid": int(pid), "role": role, "bytes": measure(int(pid))[0]})
        except ProcessLookupError:
            continue

    return rows


def save(path, report):
    path.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")


def main():
    parser = argparse.ArgumentParser(description="Compare real Studio II MCP package memory on macOS.")
    parser.add_argument("--node-package", type=Path, required=True)
    parser.add_argument("--rust-package", type=Path, required=True)
    parser.add_argument("--live-package", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--short-runs", type=int, default=3)
    parser.add_argument("--long-runs", type=int, default=3)
    parser.add_argument("--short-idle", type=float, default=1)
    parser.add_argument("--long-idle", type=float, default=65)
    options = parser.parse_args()
    if platform.system() != "Darwin":
        parser.error("macOS is required for the physical footprint metric")
    packages = {"node": Package(options.node_package), "rust": Package(options.rust_package)}
    report = {
        "metric": "macOS proc_pid_rusage physical footprint in bytes",
        "host": platform.platform(),
        "node": subprocess.check_output([shutil.which("node"), "-v"], text=True).strip(),
        "packages": {mode: package.fingerprint() for mode, package in packages.items()},
        "livePackage": None,
        "cases": [],
    }
    if options.live_package:
        live = Package(options.live_package)
        readings = []
        for index in range(5):
            if index:
                time.sleep(1)
            readings.append(live_sample(live))
        report["livePackage"] = {"fingerprint": live.fingerprint(), "samples": readings}
    tools = None
    options.output.parent.mkdir(parents=True, exist_ok=True)
    settings = [
        (options.short_runs, (1, 4), options.short_idle, 30),
        (options.long_runs, (4,), options.long_idle, 5),
    ]
    for runs, counts, idle, workload in settings:
        for number in range(1, runs + 1):
            for count in counts:
                with ThreadPoolExecutor(max_workers=2) as pool:
                    jobs = [
                        pool.submit(scenario, package, mode, count, number, idle, workload)
                        for mode, package in packages.items()
                    ]
                    for job in jobs:
                        result = job.result()
                        actual_tools = result.pop("tools")
                        if tools is None:
                            tools = actual_tools
                            report["toolNames"] = [tool["name"] for tool in actual_tools]
                            report["panelMetadataSHA256"] = result["panelMetadataSHA256"]
                        else:
                            changed = [
                                current["name"] for current, prior in zip(actual_tools, tools)
                                if current != prior
                            ]
                            assert actual_tools == tools, f"Tool definitions differed: {changed}"
                            assert result["panelMetadataSHA256"] == report["panelMetadataSHA256"]
                        report["cases"].append(result)
                save(options.output, report)


if __name__ == "__main__":
    main()
