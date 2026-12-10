# -*- coding: utf-8 -*-
"""高一(2)班 · 第一到第三次周测：一个文件三列，用于测试“空考试直接导入”"""
import json
import os
import random
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side

BASE = r"D:\DS work space\gradebook-v2"
OUT = os.path.join(BASE, "testdata")
db = json.load(open(os.path.join(BASE, "data", "grades.json"), encoding="utf-8"))
cls = next(c for c in db["classes"] if c["name"] == "高一(2)班")
students = cls["students"]

EXAM_NAMES = [
    "2026 秋 · 第一次周测（数学）",
    "2026 秋 · 第二次周测（数学）",
    "2026 秋 · 第三次周测（数学）",
]
existing = {e["name"] for e in db["exams"]}
for n in EXAM_NAMES:
    assert n not in existing, "已存在：" + n

thin = Side(style="thin", color="D9DEE6")
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)


def gen(mean, sd, seed, absent_n):
    rnd = random.Random(seed)
    absent = set(rnd.sample(range(len(students)), absent_n))
    blank = (len(students) - 1) if seed % 2 else 3   # 一个空着，测“未录入”
    out = []
    for i, s in enumerate(students):
        if i in absent:
            out.append("缺考")
        elif i == blank:
            out.append("")
        else:
            v = max(0, min(100, int(round(rnd.gauss(mean, sd)))))
            out.append(v)
    return out


cols = [
    gen(72, 9, 1001, 2),
    gen(68, 10, 1002, 1),
    gen(76, 8, 1003, 2),
]

wb = Workbook()
ws = wb.active
ws.title = "三次周测"
ws.append(["学号", "姓名"] + EXAM_NAMES)
for i, s in enumerate(students):
    ws.append([s["no"], s["name"]] + [cols[j][i] for j in range(3)])

for c in ws[1]:
    c.font = Font(name="微软雅黑", size=10, bold=True, color="5C6370")
    c.fill = PatternFill("solid", fgColor="F7F8FA")
    c.alignment = Alignment(horizontal="center", vertical="center")
    c.border = BORDER
ws.row_dimensions[1].height = 24
for row in ws.iter_rows(min_row=2):
    for c in row:
        c.font = Font(name="微软雅黑", size=11, color="1F2329")
        c.border = BORDER
        c.alignment = Alignment(horizontal="center" if c.column != 2 else "left", vertical="center")
for col, w in zip("ABCDE", (14, 12, 22, 22, 22)):
    ws.column_dimensions[col].width = w
ws.freeze_panes = "C2"
ws.sheet_view.showGridLines = False

note = wb.create_sheet("说明")
note.column_dimensions["A"].width = 92
note.sheet_view.showGridLines = False
lines = [
    ("h", "高一(2)班 · 第一到第三次周测"),
    ("t", "这三场考试在系统里还没有成绩，正好用来测「空考试能不能直接导入」。"),
    ("", ""),
    ("b", "用法 A：不建考试，直接多场导入（最快）"),
    ("t", "1. 打开「考试」→「多场导入」，班级选「高一(2)班」，选本文件。"),
    ("t", "2. 预检查里三列都会显示「未匹配」，因为考试还不存在。"),
    ("t", "3. 勾选「自动新建考试」，确认导入 —— 三场考试会按本表表头自动建好并写入成绩。"),
    ("", ""),
    ("b", "用法 B：先手动建考试，再导入（更贴近日常）"),
    ("t", "1. 在「考试」页新建三场，名称一字不差："),
    ("t", "   2026 秋 · 第一次周测（数学）"),
    ("t", "   2026 秋 · 第二次周测（数学）"),
    ("t", "   2026 秋 · 第三次周测（数学）"),
    ("t", "   满分都填 100，及格 60，优秀 85。"),
    ("t", "2. 再走「多场导入」，这次三列会直接匹配上，不需要自动新建。"),
    ("", ""),
    ("b", "表里的两种情况"),
    ("t", "· 「缺考」：导入后记为缺考，不计入均分和排名。"),
    ("t", "· 空白格：表示未录入，导入时直接跳过，不会变成 0 分。"),
    ("", ""),
    ("b", "预期结果"),
]
for j, name in enumerate(EXAM_NAMES):
    valid = len([v for v in cols[j] if isinstance(v, int)])
    absent = cols[j].count("缺考")
    blank = cols[j].count("")
    lines.append(("t", "%s：参考 %d 人、缺考 %d 人、%d 人没填（导入时跳过）。" % (name, valid, absent, blank)))
for i, (kind, text) in enumerate(lines, start=1):
    c = note.cell(row=i, column=1, value=text)
    if kind == "h":
        c.font = Font(name="微软雅黑", size=15, bold=True)
    elif kind == "b":
        c.font = Font(name="微软雅黑", size=11, bold=True, color="2B57B8")
    elif kind == "t":
        c.font = Font(name="微软雅黑", size=11, color="5C6370")
        c.alignment = Alignment(wrap_text=True, vertical="top")

path = os.path.join(OUT, "测试成绩表14-高一2班-三次周测.xlsx")
wb.save(path)
print("saved", os.path.basename(path), os.path.getsize(path))

for j, name in enumerate(EXAM_NAMES):
    vals = [v for v in cols[j] if isinstance(v, int)]
    print(name, "| 有分数", len(vals), "| 缺考", cols[j].count("缺考"), "| 空白", cols[j].count(""),
          "| 均分", round(sum(vals) / len(vals), 1))
