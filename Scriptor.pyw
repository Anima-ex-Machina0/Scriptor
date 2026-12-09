"""Start Scriptor in a dedicated desktop window."""
import ctypes
import os
from pathlib import Path
import subprocess
import sys
import threading

from server import Handler, ThreadingHTTPServer


def main():
    edge = next((path for key in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA")
                 if (root := os.getenv(key))
                 and (path := Path(root) / "Microsoft/Edge/Application/msedge.exe").is_file()), None)
    if edge is None:
        raise RuntimeError("Для открытия окна Scriptor установите Microsoft Edge.")
    folder = Path(os.environ["LOCALAPPDATA"]) / "Scriptor"
    folder.mkdir(exist_ok=True)
    with (folder / "scriptor.log").open("a", encoding="utf-8") as log:
        sys.stderr = log
        try:
            server = ThreadingHTTPServer(("127.0.0.1", 8765), Handler)
        except OSError as error:
            raise RuntimeError("Порт 8765 занят. Проверьте, открыт ли Scriptor.") from error
        with server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                subprocess.run([str(edge), "--app=http://127.0.0.1:8765/",
                                "--user-data-dir=" + str(folder / "Profile"),
                                "--no-first-run", "--disable-background-mode"], check=True)
            finally:
                server.shutdown()


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        ctypes.windll.user32.MessageBoxW(None, str(error), "Scriptor", 16)
