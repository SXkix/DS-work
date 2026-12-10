# -*- coding: utf-8 -*-
"""生成三份测试成绩表（对应站点内置的三个班级）"""
import os
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)))
FONT = "微软雅黑"
INK = "1F2329"
SUB = "5C6370"
LINE = "D9DEE6"
ACCENT = "2B57B8"
SOFT = "EDF2FE"

thin = Side(style="thin", color=LINE)
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)


def sheet_data(wb, name, title, rows, full, passline, excellent):
    ws = wb.active
    ws.title = name

    ws.merge_cells("A1:D1")
    c = ws["A1"]
    c.value = title
    c.font = Font(name=FONT, size=14, bold=True, color=INK)
    c.alignment = Alignment(horizontal="left", vertical="center")
    c.fill = PatternFill("solid", fgColor=SOFT)
    ws.row_dimensions[1].height = 34

    headers = ["学号", "姓名", "分数", "备注"]
    for i, h in enumerate(headers, start=1):
        cell = ws.cell(row=2, column=i, value=h)
        cell.font = Font(name=FONT, size=10, bold=True, color=SUB)
        cell.fill = PatternFill("solid", fgColor="F7F8FA")
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = BORDER
    ws.row_dimensions[2].height = 26

    for r, (no, sname, score, note) in enumerate(rows, start=3):
        a = ws.cell(row=r, column=1, value=str(no))
        a.number_format = "@"
        a.alignment = Alignment(horizontal="center", vertical="center")
        b = ws.cell(row=r, column=2, value=sname)
        b.alignment = Alignment(horizontal="left", vertical="center")
        ccell = ws.cell(row=r, column=3, value=score if score is not None else None)
        ccell.alignment = Alignment(horizontal="center", vertical="center")
        d = ws.cell(row=r, column=4, value=note or None)
        d.alignment = Alignment(horizontal="left", vertical="center")
        for cell in (a, b, ccell, d):
            cell.font = Font(name=FONT, size=11, color=INK)
            cell.border = BORDER
        if score == 0 and score is not None:
            ccell.font = Font(name=FONT, size=11, bold=True, color="D93A3A")
        if note and "缺考" in str(note):
            d.font = Font(name=FONT, size=11, color="D97706")
        ws.row_dimensions[r].height = 24

    for col, w in zip("ABCD", (14, 12, 10, 34)):
        ws.column_dimensions[col].width = w
    ws.freeze_panes = "A3"
    ws.sheet_view.showGridLines = False
    return ws


def sheet_notes(wb, lines):
    ws = wb.create_sheet("说明")
    ws.column_dimensions["A"].width = 92
    ws.sheet_view.showGridLines = False
    r = 1
    for kind, text in lines:
        cell = ws.cell(row=r, column=1, value=text)
        if kind == "h":
            cell.font = Font(name=FONT, size=15, bold=True, color=INK)
            ws.row_dimensions[r].height = 32
        elif kind == "b":
            cell.font = Font(name=FONT, size=11, bold=True, color=ACCENT)
            ws.row_dimensions[r].height = 24
        else:
            cell.font = Font(name=FONT, size=11, color=SUB)
            cell.alignment = Alignment(wrap_text=True, vertical="top")
            ws.row_dimensions[r].height = 20 if len(text) < 60 else 34
        r += 1
    return ws


def build(filename, sheet_name, title, rows, full, passline, excellent, intro, expected):
    wb = Workbook()
    sheet_data(wb, sheet_name, title, rows, full, passline, excellent)
    lines = [
        ("h", "使用说明"),
        ("t", intro),
        ("", ""),
        ("b", "怎么用（3 步）"),
        ("t", "1. 网站里打开「考试」→ 新建考试，名称填 " + title + "，满分 " + str(full) + "，及格线 " + str(passline) + "，优秀线 " + str(excellent) + "。"),
        ("t", "2. 打开「成绩录入」，选这场考试和班级「" + sheet_name + "」。"),
        ("t", "3. 点「批量粘贴」，回到本表选中 A1:D" + str(len(rows) + 2) + " 复制，粘贴进文本框，点导入。"),
        ("", ""),
        ("b", "本表测试点"),
        ("t", "· 姓名与内置班级名单一致，可直接匹配（无需先导名单）"),
        ("t", "· 表头、标题行会被自动跳过，不会当成学生"),
    ]
    for e in expected:
        lines.append(("t", e))
    lines += [
        ("", ""),
        ("b", "预期结果"),
        ("t", "如果读到的均分、人数与上面一致，说明导入和统计都正常。"),
        ("", ""),
        ("b", "提示"),
        ("t", "导入只会覆盖本场考试的数据，不会影响其他考试。想重来一次，直接再粘贴一遍即可。"),
    ]
    sheet_notes(wb, lines)
    wb.properties.title = title
    wb.properties.creator = "成绩分析 · 测试数据"
    path = os.path.join(OUT, filename)
    wb.save(path)
    return path


# ---------------- 表 1：常规数据 ----------------
c1 = [
    ("20260101", "王梓涵", 88, ""), ("20260102", "李思远", 76, ""),
    ("20260103", "张雨萱", 92, ""), ("20260104", "刘子墨", 65, ""),
    ("20260105", "陈嘉懿", 71, ""), ("20260106", "杨浩然", 84, ""),
    ("20260107", "赵梓萱", 79, ""), ("20260108", "黄诗涵", 95, ""),
    ("20260109", "周子涵", 58, ""), ("20260110", "吴雨桐", 82, ""),
    ("20260111", "徐若曦", 69, ""), ("20260112", "孙一诺", 74, ""),
    ("20260113", "马艺涵", 90, ""), ("20260114", "朱可欣", 63, ""),
    ("20260115", "胡睿泽", 77, ""),
]
avg1 = sum(r[2] for r in c1) / len(c1)

# ---------------- 表 2：异常数据 ----------------
c2 = [
    ("20260201", "郭子轩", 96, ""),
    ("20260202", "何欣怡", None, "缺考"),
    ("20260203", "高一鸣", 0, "0 分也要正常参与统计"),
    ("20260204", "林清越", 100, "满分"),
    ("20260205", "罗嘉言", 108, "超满分，测试自动纠正为 100"),
    ("20260206", "郑思琪", None, "缺考（病假）"),
    ("20260207", "梁文博", 55, ""),
    ("20260208", "谢梓萱", 73, ""),
    ("20260209", "唐予涵", 88, ""),
    ("20260210", "许晋安", 62, ""),
    ("20260211", "邓佳宁", 81, ""),
    ("20260212", "曹梦琪", 94, ""),
    ("20260213", "彭宇航", None, "未录入"),
    ("20260214", "曾若彤", 47, ""),
    ("20260299", "测试同学", 66, "本班没有此人，测未匹配提示"),
    ("20260298", "张三", 77, "本班没有此人，测未匹配提示"),
]
valid2 = [min(r[2], 100) for r in c2 if r[2] is not None and r[0] < "20260290"]
avg2 = sum(valid2) / len(valid2)

# ---------------- 表 3：满分 50 + 乱序 ----------------
c3_raw = [
    ("20260301", "萧亦然", 90, ""), ("20260302", "田静宜", 76, ""),
    ("20260303", "董沐阳", 82, ""), ("20260304", "袁语彤", 58, ""),
    ("20260305", "潘子豪", 100, ""), ("20260306", "蒋雨薇", 66, ""),
    ("20260307", "蔡明轩", 72, ""), ("20260308", "余思彤", 94, ""),
    ("20260309", "杜晨阳", 48, ""), ("20260310", "叶知秋", 84, ""),
    ("20260311", "程子谦", 78, "转出"),
    ("20260312", "苏晚晴", 62, ""),
]
order = [8, 0, 11, 3, 6, 1, 9, 5, 2, 10, 4, 7]
c3 = [c3_raw[i] for i in order]
avg3 = sum(r[2] for r in c3) / len(c3)

files = []
files.append(build(
    "测试成绩表1-高一2班-满分100.xlsx", "高一(2)班",
    "2026 秋 · 第四次月考（数学）", c1, 100, 60, 85,
    "这一份是最普通的场景：全班 15 人，全部分数正常，用来验证导入、排名、均分是否准确。",
    ["· 预期：匹配 15 人，缺考 0，均分 %.1f，最高 95，最低 58" % avg1,
     "· 排名第 1 应是 黄诗涵 95 分，第 2 张雨萱 92 分"]
))

files.append(build(
    "测试成绩表2-高一5班-异常数据.xlsx", "高一(5)班",
    "2026 秋 · 第四次月考（数学）", c2, 100, 60, 85,
    "这一份专门放异常值：缺考、0 分、满分、超满分、未录入，以及两个不在本班名单里的名字。",
    ["· 缺考 2 人（何欣怡、郑思琪），不计入均分与排名",
     "· 罗嘉言填 108，导入时应自动纠正为 100",
     "· 彭宇航 未录入，不计入均分",
     "· 测试同学、张三 不在本班名单，应提示「2 条未匹配」",
     "· 预期：参考 11 人，缺考 2 人，均分 %.1f" % avg2]
))

files.append(build(
    "测试成绩表3-高二3班-打乱顺序.xlsx", "高二(3)班",
    "2026 秋 · 第四次月考（数学）", c3, 100, 60, 85,
    "这一份同样是满分 100，但名单顺序是打乱的，而且有个别分数特别低，用来验证按姓名匹配和排名是否正确。",
    ["· 顺序故意打乱，导入后应按姓名正确对上号（学号仅作展示）",
     "· 程子谦 备注「转出」，分数仍会参与统计（本版没有转出状态字段）",
     "· 预期：匹配 12 人，均分 %.1f，潘子豪 100 分排第 1，杜晨阳 48 分排最后" % avg3]
))

for p in files:
    print("saved", p, os.path.getsize(p))

