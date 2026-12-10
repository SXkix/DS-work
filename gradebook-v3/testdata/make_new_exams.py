# -*- coding: utf-8 -*-
"""生成三场新考试的测试成绩（单场导入用），外加一个三列合并的多场文件"""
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
existing = {e["name"] for e in db["exams"]}

EXAMS = [
    ("2026 秋 · 第四次月考（数学）", 74, 9, 101),
    ("2026 秋 · 第五次月考（数学）", 68, 10, 202),
    ("2026 秋 · 期末考试（数学）", 78, 8, 303),
]
for name, _, _, _ in EXAMS:
    assert name not in existing, "考试已存在：" + name

thin = Side(style="thin", color="D9DEE6")
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)


def style(ws, ncol):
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
    ws.column_dimensions["A"].width = 14
    ws.column_dimensions["B"].width = 12
    if ncol >= 3:
        ws.column_dimensions["C"].width = 10
    if ncol >= 4:
        ws.column_dimensions["D"].width = 22
    ws.freeze_panes = "A2"
    ws.sheet_view.showGridLines = False


def notes(wb, lines):
    ws = wb.create_sheet("说明")
    ws.column_dimensions["A"].width = 88
    ws.sheet_view.showGridLines = False
    for i, (kind, text) in enumerate(lines, start=1):
        c = ws.cell(row=i, column=1, value=text)
        if kind == "h":
            c.font = Font(name="微软雅黑", size=15, bold=True)
        elif kind == "b":
            c.font = Font(name="微软雅黑", size=11, bold=True, color="2B57B8")
        elif kind == "t":
            c.font = Font(name="微软雅黑", size=11, color="5C6370")
            c.alignment = Alignment(wrap_text=True, vertical="top")


def gen(name, mean, noise, seed, absent_n):
    rnd = random.Random(seed)
    rows = []
    absent_idx = set(rnd.sample(range(len(students)), absent_n))
    zero_idx = rnd.randrange(len(students))
    for i, s in enumerate(students):
        if i in absent_idx:
            rows.append((s["no"], s["name"], "缺考", "缺考"))
            continue
        v = int(round(rnd.gauss(mean, noise)))
        v = max(0, min(100, v))
        if i == zero_idx:
            v = 0
        note = "0 分" if v == 0 else ""
        rows.append((s["no"], s["name"], v, note))
    return rows


files = []
for name, mean, noise, seed in EXAMS:
    rows = gen(name, mean, noise, seed, 2 if seed != 202 else 1)
    wb = Workbook()
    ws = wb.active
    ws.title = "成绩"
    ws.append(["学号", "姓名", "分数", "备注"])
    for r in rows:
        ws.append(list(r))
    style(ws, 4)
    notes(wb, [
        ("h", name),
        ("t", "这一份是单场导入用的：一个文件 = 一场考试。"),
        ("", ""),
        ("b", "怎么用"),
        ("t", "1. 打开「考试」→ 新建考试，名称必须填：" + name + "，满分 100，及格 60，优秀 85。"),
        ("t", "2. 打开「成绩录入」，考试选这场，班级选「高一(2)班」。"),
        ("t", "3. 点「导入 Excel」→ 选本文件 → 预检查应显示「可导入 %d」，确认导入。" % (len(rows) - sum(1 for r in rows if r[2] == "缺考"))),
        ("", ""),
        ("b", "说明"),
        ("t", "· 有 1-2 个「缺考」，用于验证缺考不计分。"),
        ("t", "· 有一名 0 分（不是缺考），用于验证 0 分照常参与统计。"),
        ("t", "· 三场考试的分数分布故意不同，方便检查有没有串场。"),
    ])
    path = os.path.join(OUT, "测试成绩表%d-%s.xlsx" % (10 + len(files), name.split("· ")[1].replace("（数学）", "")))
    wb.save(path)
    files.append((path, rows))

# 合并的三列文件
wb = Workbook()
ws = wb.active
ws.title = "三场新考试"
ws.append(["学号", "姓名"] + [n for n, _, _, _ in EXAMS])
all_rows = []
for idx, (name, mean, noise, seed) in enumerate(EXAMS):
    all_rows.append(gen(name, mean, noise, seed, 2))
for i, s in enumerate(students):
    row = [s["no"], s["name"]]
    for idx in range(len(EXAMS)):
        row.append(all_rows[idx][i][2])
    ws.append(row)
style(ws, 5)
notes(wb, [
    ("h", "三场新考试 · 多场导入"),
    ("t", "一个文件三列，导入后会自动建三场考试。"),
    ("", ""),
    ("b", "怎么用"),
    ("t", "1. 打开「考试」→「多场导入」，班级选「高一(2)班」，选本文件。"),
    ("t", "2. 预检查会显示三列都「未匹配」，并勾选「自动新建考试」。"),
    ("t", "3. 确认导入，会新建三场考试并写入成绩。"),
    ("", ""),
    ("b", "说明"),
    ("t", "· 自动建考试时的满分固定为 100，如果某场是 50 分卷，请先用「考试」页手动建好再导入。"),
])
path = os.path.join(OUT, "测试成绩表13-三场新考试-多场导入.xlsx")
wb.save(path)
files.append((path, None))

for p, _ in files:
    print("saved", os.path.basename(p), os.path.getsize(p))
print("roster:", [s["name"] for s in students][:5], "...", len(students), "人")
