import json
import tempfile
import unittest
from http.client import HTTPConnection
from pathlib import Path
from urllib.parse import urlsplit

from live import SHELL, Stream, assets, serve


class Live(unittest.TestCase):
    def test_no_other_files(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            with self.assertRaises(FileNotFoundError):
                assets(p)
            for name in [
                *SHELL,
                "data.json",
                "ibm-plex-mono-VVV.woff2",
                "once.db",
                "README.md",
                "test.js",
                "index.html",
            ]:
                (p / name).write_text("demo")
            self.assertEqual(
                set(assets(p)),
                {"/watch.html", "/watch.js", "/watch.css", "/ibm-plex-mono-VVV.woff2"},
            )

    def test_local_stream_is_read_only(self):
        stream = Stream()
        with serve({"/watch.html": ("text/html", b"screen")}, stream) as url:

            def ask(name, method="GET", **kw):
                client = HTTPConnection(urlsplit(url).netloc, timeout=2)
                try:
                    client.request(method, name, headers=kw)
                    response = client.getresponse()
                    return (
                        response.status,
                        response.getheader("Cache-Control"),
                        response.read(),
                    )
                finally:
                    client.close()

            self.assertEqual(ask("/watch.html"), (200, "no-store", b"screen"))
            key = {"X-Once-View": stream.token}
            for path in [
                "/progress",
                "/watch.html/../show.py",
                "/",
                "/watch.html?open=1",
                "/press.py",
                "/demo.json",
            ]:
                self.assertEqual(ask(path)[0], 404)
            self.assertNotEqual(ask("/progress", "POST", **key)[0], 200)
            self.assertEqual(ask("/progress", Host="example.invalid", **key)[0], 404)
            self.assertEqual(
                ask("/progress", Origin="https://example.invalid", **key)[0], 404
            )
            self.assertFalse(stream.ready.is_set())
            self.assertEqual(ask("/progress", **key), (200, "no-store", b"[]"))
            self.assertTrue(stream.ready.is_set())
            stream.push({"type": "begin"})
            stream.push({"type": "result", "row": {"number": 1}})
            self.assertEqual(json.loads(ask("/progress", **key)[2]), stream.items)
            self.assertNotIn(stream.token, stream.packet().decode())
            self.assertNotEqual(stream.token, Stream().token)
