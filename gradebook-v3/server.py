# -*- coding: utf-8 -*-
"""
成绩分析 v2 · 本地服务
只监听 127.0.0.1，数据保存在同目录 data/grades.json

Excel 读写优先用 openpyxl；没装时自动退回到内置实现（纯标准库），
所以 start.bat 用系统 Python 也能正常导入/导出。
"""
import base64
import glob
import io
import json
import os
import re
import sys
import time
import threading
import urllib.request
import webbrowser
import zipfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(ROOT, "data")
DATA_FILE = os.path.join(DATA_DIR, "grades.json")
BAK_FILE = DATA_FILE + ".bak"
MAX_BODY = 20 * 1024 * 1024

try:
    from openpyxl import Workbook, load_workbook
    from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
    from openpyxl.utils import get_column_letter
    HAS_OPENPYXL = True
except Exception:
    HAS_OPENPYXL = False

FONT_NAME = "微软雅黑"

BACKUP_DIR = os.path.join(ROOT, 'backups')
BACKUP_KEEP = 30
BACKUP_INTERVAL = 3600


def _backup_files():
    if not os.path.isdir(BACKUP_DIR):
        return []
    return sorted(glob.glob(os.path.join(BACKUP_DIR, 'grades-*.json')))


def _backup_now(data):
    os.makedirs(BACKUP_DIR, exist_ok=True)
    path = os.path.join(BACKUP_DIR, 'grades-%s.json' % time.strftime('%Y%m%d-%H%M%S'))
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    files = _backup_files()
    for old in files[:-BACKUP_KEEP]:
        try:
            os.remove(old)
        except OSError:
            pass
    return path


def _maybe_backup(data):
    files = _backup_files()
    if files:
        try:
            if time.time() - os.path.getmtime(files[-1]) < BACKUP_INTERVAL:
                return None
        except OSError:
            pass
    return _backup_now(data)


NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RELNS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


# --------------------------------------------------------------------------
# 内置 Excel 读写（openpyxl 不可用时）
# --------------------------------------------------------------------------
def _col_index(ref):
    n = 0
    for ch in ref:
        if ch.isalpha():
            n = n * 26 + (ord(ch.upper()) - 64)
        else:
            break
    return max(0, n - 1)


def _col_letter(i):
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def _builtin_parse(raw):
    z = zipfile.ZipFile(io.BytesIO(raw))
    names = z.namelist()

    shared = []
    if "xl/sharedStrings.xml" in names:
        root = ET.fromstring(z.read("xl/sharedStrings.xml"))
        for si in root.iter(NS + "si"):
            shared.append("".join(t.text or "" for t in si.iter(NS + "t")))

    wb = ET.fromstring(z.read("xl/workbook.xml"))
    relmap = {}
    if "xl/_rels/workbook.xml.rels" in names:
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        for rel in rels:
            relmap[rel.get("Id")] = rel.get("Target")

    result = []
    for sh in wb.iter(NS + "sheet"):
        name = sh.get("name")
        target = relmap.get(sh.get(RELNS + "id"), "")
        if target.startswith("/"):
            path = target.lstrip("/")
        elif target.startswith("xl/"):
            path = target
        else:
            path = "xl/" + target
        if path not in names:
            continue
        root = ET.fromstring(z.read(path))
        rows = []
        for row in root.iter(NS + "row"):
            cells = {}
            maxc = -1
            for c in row.iter(NS + "c"):
                ci = _col_index(c.get("r") or "A")
                t = c.get("t")
                v = c.find(NS + "v")
                if t == "s" and v is not None:
                    try:
                        val = shared[int(v.text)]
                    except Exception:
                        val = ""
                elif t == "inlineStr":
                    is_el = c.find(NS + "is")
                    val = "".join(x.text or "" for x in is_el.iter(NS + "t")) if is_el is not None else ""
                elif t == "b" and v is not None:
                    val = "TRUE" if v.text == "1" else "FALSE"
                else:
                    val = v.text if v is not None else ""
                cells[ci] = val
                maxc = max(maxc, ci)
            if maxc < 0:
                continue
            vals = [cells.get(i, "") for i in range(maxc + 1)]
            if any(str(x).strip() for x in vals):
                rows.append(vals)
        result.append({"name": name, "rows": rows})
    z.close()
    return result


def _builtin_sheet_xml(rows, widths=None):
    out = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
           '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">']
    if widths:
        cols = []
        for i, w in enumerate(widths):
            if not w:
                continue
            cols.append('<col min="%d" max="%d" width="%s" customWidth="1"/>' % (i + 1, i + 1, w))
        if cols:
            out.append("<cols>" + "".join(cols) + "</cols>")
    out.append("<sheetData>")
    for r, row in enumerate(rows, start=1):
        out.append('<row r="%d">' % r)
        for c, v in enumerate(row):
            if v is None or v == "":
                continue
            ref = _col_letter(c) + str(r)
            if isinstance(v, bool):
                out.append('<c r="%s" t="b"><v>%d</v></c>' % (ref, 1 if v else 0))
            elif isinstance(v, (int, float)):
                out.append('<c r="%s"><v>%s</v></c>' % (ref, v))
            else:
                out.append('<c r="%s" t="inlineStr"><is><t xml:space="preserve">%s</t></is></c>'
                           % (ref, escape(str(v))))
        out.append("</row>")
    out.append("</sheetData></worksheet>")
    return "".join(out)


def _builtin_build(sheets):
    ct = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
          '<Default Extension="xml" ContentType="application/xml"/>',
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>']
    wb_sheets = []
    rels = []
    for i, s in enumerate(sheets):
        ct.append('<Override PartName="/xl/worksheets/sheet%d.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' % (i + 1))
        wb_sheets.append('<sheet name="%s" sheetId="%d" r:id="rId%d"/>'
                         % (escape((s.get("name") or ("Sheet%d" % (i + 1)))[:31]), i + 1, i + 1))
        rels.append('<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet%d.xml"/>' % (i + 1, i + 1))
    ct.append("</Types>")

    workbook = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                "<sheets>" + "".join(wb_sheets) + "</sheets></workbook>")

    rels.append('<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>')
    wb_rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
               '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
               + "".join(rels) + "</Relationships>")

    root_rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                 '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                 '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
                 "</Relationships>")

    styles = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
              '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
              '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>'
              '<fills count="2"><fill><patternFill patternType="none"/></fill>'
              '<fill><patternFill patternType="gray125"/></fill></fills>'
              '<borders count="1"><border/></borders>'
              '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
              '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>'
              "</styleSheet>")

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", "".join(ct))
        z.writestr("_rels/.rels", root_rels)
        z.writestr("xl/workbook.xml", workbook)
        z.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        z.writestr("xl/styles.xml", styles)
        for i, s in enumerate(sheets):
            z.writestr("xl/worksheets/sheet%d.xml" % (i + 1),
                       _builtin_sheet_xml(s.get("rows") or [], s.get("widths")))
    return buf.getvalue()


# --------------------------------------------------------------------------
# openpyxl 版本
# --------------------------------------------------------------------------
def _style_sheet(ws, widths=None):
    thin = Side(style="thin", color="D9DEE6")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    for cell in ws[1]:
        cell.font = Font(name=FONT_NAME, size=10, bold=True, color="5C6370")
        cell.fill = PatternFill("solid", fgColor="F7F8FA")
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = border
    ws.row_dimensions[1].height = 24
    for row in ws.iter_rows(min_row=2):
        for cell in row:
            cell.font = Font(name=FONT_NAME, size=11, color="1F2329")
            cell.border = border
            cell.alignment = Alignment(vertical="center")
    if widths:
        for i, w in enumerate(widths, start=1):
            ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = "A2"
    ws.sheet_view.showGridLines = False


class LocalHTTPServer(ThreadingHTTPServer):
    # Windows 上 SO_REUSEADDR 允许两个进程绑同一端口，必须关掉，否则会起出第二个实例
    allow_reuse_address = False
    daemon_threads = True


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        path = self.path.split("?")[0]
        if path.endswith("/") or path.endswith((".html", ".js", ".css")):
            self.send_header("Cache-Control", "no-store, must-revalidate")
        super().end_headers()

    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0:
            raise ValueError("请求为空")
        if n > MAX_BODY:
            raise ValueError("文件太大")
        return json.loads(self.rfile.read(n).decode("utf-8"))

    def _safe_write(self, data):
        os.makedirs(DATA_DIR, exist_ok=True)
        tmp = DATA_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
        if os.path.exists(DATA_FILE):
            try:
                os.replace(DATA_FILE, BAK_FILE)
            except OSError:
                pass
        os.replace(tmp, DATA_FILE)
        try:
            _maybe_backup(data)
        except Exception:
            pass

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/api/data":
            if os.path.exists(DATA_FILE):
                try:
                    with open(DATA_FILE, "r", encoding="utf-8") as f:
                        return self._json(json.load(f))
                except Exception as e:
                    return self._json({"error": "数据文件读取失败: %s" % e}, 500)
            return self._json({"empty": True})
        if path == "/api/backups":
            files = _backup_files()
            items = []
            for f in reversed(files):
                try:
                    items.append({
                        "name": os.path.basename(f),
                        "time": int(os.path.getmtime(f)),
                        "size": os.path.getsize(f)
                    })
                except OSError:
                    continue
            return self._json({"ok": True, "dir": BACKUP_DIR, "keep": BACKUP_KEEP, "backups": items})
        if path == "/api/ping":
            return self._json({
                "ok": True, "version": 3, "xlsx": True,
                "engine": "openpyxl" if HAS_OPENPYXL else "builtin",
                "root": ROOT
            })
        if path.startswith("/api/"):
            return self._json({"ok": False, "error": "unknown api"}, 404)
        return super().do_GET()

    def do_POST(self):
        path = self.path.split("?")[0]
        try:
            if path == "/api/data":
                data = self._read_json()
                if not isinstance(data, dict) or "classes" not in data:
                    raise ValueError("数据结构不正确")
                self._safe_write(data)
                return self._json({"ok": True})
            if path == "/api/xlsx/parse":
                return self._api_parse()
            if path == "/api/xlsx/build":
                return self._api_build()
            if path == "/api/backup":
                return self._api_backup()
            if path == "/api/backup/restore":
                return self._api_restore()
            return self._json({"ok": False, "error": "not found"}, 404)
        except Exception as e:
            return self._json({"ok": False, "error": str(e)}, 400)

    def _api_backup(self):
        if not os.path.exists(DATA_FILE):
            return self._json({'ok': False, 'error': '还没有数据文件'}, 400)
        with open(DATA_FILE, 'r', encoding='utf-8') as f:
            data = json.load(f)
        path = _backup_now(data)
        files = _backup_files()
        return self._json({'ok': True, 'file': os.path.basename(path), 'count': len(files)})

    def _api_restore(self):
        payload = self._read_json()
        name = os.path.basename(payload.get('name') or '')
        src = os.path.join(BACKUP_DIR, name)
        if not name.startswith('grades-') or not name.endswith('.json') or not os.path.exists(src):
            return self._json({'ok': False, 'error': '备份文件不存在'}, 400)
        with open(src, 'r', encoding='utf-8') as f:
            data = json.load(f)
        if isinstance(data, dict) and os.path.exists(DATA_FILE):
            try:
                _backup_now(json.load(open(DATA_FILE, encoding='utf-8')))
            except Exception:
                pass
        self._safe_write(data)
        return self._json({'ok': True})

    def _api_parse(self):
        payload = self._read_json()
        raw = base64.b64decode(payload.get("data") or "")
        if HAS_OPENPYXL:
            wb = load_workbook(io.BytesIO(raw), data_only=True, read_only=True)
            sheets = []
            for ws in wb.worksheets:
                rows = []
                for i, row in enumerate(ws.iter_rows(values_only=True)):
                    if i >= 3000:
                        break
                    cells = []
                    for v in row:
                        if v is None:
                            cells.append("")
                        elif isinstance(v, float) and v.is_integer():
                            cells.append(int(v))
                        else:
                            cells.append(str(v) if not isinstance(v, (int, float)) else v)
                    if any(str(c).strip() for c in cells):
                        rows.append(cells)
                sheets.append({"name": ws.title, "rows": rows})
            wb.close()
        else:
            sheets = _builtin_parse(raw)
        return self._json({"ok": True, "sheets": sheets})

    def _api_build(self):
        payload = self._read_json()
        sheets = payload.get("sheets") or []
        if not sheets:
            raise ValueError("没有内容")

        used = set()

        def unique_name(raw, idx):
            """清理非法字符 + 截断 31 字符 + 去重（Excel 不允许重名工作表）"""
            base = re.sub(r"[\[\]:*?/\\]", "", raw or ("Sheet%d" % (idx + 1))).strip()
            base = (base or ("Sheet%d" % (idx + 1)))[:31]
            name = base
            k = 2
            while name.lower() in used:
                suffix = "(%d)" % k
                name = base[:31 - len(suffix)] + suffix
                k += 1
            used.add(name.lower())
            return name

        if HAS_OPENPYXL:
            wb = Workbook()
            wb.remove(wb.active)
            for i, s in enumerate(sheets):
                ws = wb.create_sheet(title=unique_name(s.get("name"), i))
                for row in s.get("rows") or []:
                    ws.append(row)
                if ws.max_row >= 1:
                    _style_sheet(ws, s.get("widths"))
            buf = io.BytesIO()
            wb.save(buf)
            raw = buf.getvalue()
        else:
            clean = []
            for i, s in enumerate(sheets):
                clean.append({
                    "name": unique_name(s.get("name"), i),
                    "rows": s.get("rows") or [],
                    "widths": s.get("widths")
                })
            raw = _builtin_build(clean)
        return self._json({
            "ok": True,
            "filename": payload.get("filename") or "export.xlsx",
            "data": base64.b64encode(raw).decode("ascii")
        })


def _probe(port):
    try:
        with urllib.request.urlopen("http://127.0.0.1:%d/api/ping" % port, timeout=0.6) as r:
            return json.loads(r.read().decode("utf-8")).get("ok") is True
    except Exception:
        return False


def _open_existing(port):
    url = "http://127.0.0.1:%d/" % port
    print("=" * 50)
    print("  成绩分析已经在运行：%s" % url)
    print("  已为你打开浏览器，本窗口 3 秒后自动关闭。")
    print("=" * 50)
    try:
        webbrowser.open(url)
    except Exception:
        pass
    time.sleep(3)
    sys.exit(2)


def main():
    httpd = None
    port = None
    for p in range(8767, 8790):
        try:
            httpd = LocalHTTPServer(("127.0.0.1", p), Handler)
            port = p
            break
        except OSError:
            # 端口被占用：如果占用者就是成绩分析，直接打开浏览器退出
            if _probe(p):
                _open_existing(p)
                return
            continue
    if httpd is None:
        print("端口 8767-8789 都被占用，无法启动。")
        input("按回车退出...")
        return

    url = "http://127.0.0.1:%d/" % port
    print("=" * 50)
    print("  成绩分析 v0.3.5 已启动")
    print("  地址：%s" % url)
    print("  数据：%s" % DATA_FILE)
    print("  Excel：%s" % ("openpyxl" if HAS_OPENPYXL else "内置引擎（无需安装）"))
    print("  关闭这个窗口即停止服务")
    print("=" * 50)
    threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()



