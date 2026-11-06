"""复刻台原型本地预览服务（纯 Python 标准库，只绑 127.0.0.1，不联网）

用法：
    python serve.py              启动并自动打开浏览器（端口默认 52900，占用就往后找）
    python serve.py 53000        指定端口
    python serve.py --no-open    只起服务，不开浏览器
"""
import http.server
import os
import socketserver
import sys
import threading
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
BASE_PORT = int(ARGS[0]) if ARGS else 52900
OPEN = "--no-open" not in sys.argv


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write("[serve] %s\n" % (fmt % args))


def main():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = None
    for port in range(BASE_PORT, BASE_PORT + 10):
        try:
            httpd = socketserver.TCPServer(("127.0.0.1", port), Handler)
            break
        except OSError:
            continue
    if httpd is None:
        print("端口 %d-%d 都被占用了，换个端口再试：python serve.py 53100" % (BASE_PORT, BASE_PORT + 9))
        return 1

    url = "http://127.0.0.1:%d/" % httpd.server_address[1]
    print("复刻台原型已启动：%s" % url, flush=True)
    print("（按 Ctrl+C 或关掉本窗口即停止服务；数据只在本机，不上传）", flush=True)
    if OPEN:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止。")
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
