# -*- coding: utf-8 -*-
"""生成三份 40 人以上班级的多场考试成绩表（可直接用于 v0.2 的多场导入）"""
import json
import os
import random
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side

BASE = r"D:\DS work space\gradebook-v2"
OUT = os.path.join(BASE, "testdata")
db = json.load(open(os.path.join(BASE, "data", "grades.json"), encoding="utf-8"))
EXAMS = sorted(db["exams"], key=lambda e: e["date"])

SURNAMES = list("王李张刘陈杨赵黄周吴徐孙马朱胡郭何林罗郑梁谢宋唐许韩冯邓曹彭曾萧田董潘袁蔡蒋余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛段雷侯龙史陶黎贺顾毛郝龚邵万钱严武戴莫孔向汤")
GIVEN = ["子涵", "雨萱", "思远", "梓豪", "欣怡", "浩然", "嘉怡", "宇轩", "若曦", "一诺",
         "子墨", "诗涵", "睿泽", "可欣", "明轩", "佳琪", "宇航", "梦琪", "知秋", "子谦",
         "晚晴", "语彤", "沐阳", "静宜", "亦然", "清越", "嘉言", "文博", "若彤", "欣妍",
         "天佑", "芷若", "俊杰", "欣悦", "志强", "雅静", "梦瑶", "家豪", "思琪", "雨泽",
         "晨曦", "书瑶", "泽宇", "梓萱", "嘉懿", "子昂", "婉清", "敬轩"]

thin = Side(style="thin", color="D9DEE6")
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)


def make_names(rnd, n):
    used = set()
    out = []
    while len(out) < n:
        name = rnd.choice(SURNAMES) + rnd.choice(GIVEN)
        if name in used:
            continue
        used.add(name)
        out.append(name)
    return out


def build(class_name, prefix, count, seed, file_name):
    rnd = random.Random(seed)
    names = make_names(rnd, count)
    students = []
    for i, name in enumerate(names):
        ability = max(35, min(96, rnd.gauss(73, 11)))
        trend = rnd.gauss(0, 1.6)
        no = prefix + str(i + 1).zfill(2)
        students.append({"no": no, "name": name, "ability": ability, "trend": trend})

    wb = Workbook()
    ws = wb.active
    ws.title = class_name[:31]

    head = ["学号", "姓名"] + [e["name"] for e in EXAMS]
    ws.append(head)

    for s in students:
        row = [s["no"], s["name"]]
        for k, e in enumerate(EXAMS):
            full = e["full"]
            base = s["ability"] + s["trend"] * k * 0.8 + rnd.gauss(0, 3.2)
            score = round(base * full / 100.0)
            score = max(0, min(full, score))
            roll = rnd.random()
            if roll < 0.03:
                row.append("缺考")
            elif roll < 0.035:
                row.append("")
            else:
                row.append(score)
        ws.append(row)

    # 样式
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
    ws.column_dimensions["A"].width = 12
    ws.column_dimensions["B"].width = 12
    for i in range(3, len(head) + 1):
        ws.column_dimensions[chr(64 + i)].width = 19
    ws.freeze_panes = "C2"
    ws.sheet_view.showGridLines = False

    # 说明
    note = wb.create_sheet("说明")
    note.column_dimensions["A"].width = 92
    note.sheet_view.showGridLines = False
    lines = [
        ("h", "%s · %d 人 · 6 场考试" % (class_name, count)),
        ("t", "这张表同时可以当名单表和成绩表用，分两步导入。"),
        ("", ""),
        ("b", "第一步：建班 + 导名单"),
        ("t", "1. 打开「班级」→ 新建班级，名称必须填：%s" % class_name),
        ("t", "2. 进这个班，点「Excel 导入」，选本文件 → 确认导入，会加进 %d 名学生。" % count),
        ("", ""),
        ("b", "第二步：导入 6 场考试的成绩"),
        ("t", "3. 打开「考试」→ 多场导入，班级选 %s，再选一次本文件。" % class_name),
        ("t", "4. 预检查里应该显示：匹配到考试 6，学生 %d。" % count),
        ("t", "5. 点确认导入，6 场考试一次写完。"),
        ("", ""),
        ("b", "说明"),
        ("t", "· 表头里的 6 个考试名称与系统里现有考试一一对应，不要改。"),
        ("t", "· 少数格子是「缺考」或留空，用来测试缺考不计分的逻辑。"),
        ("t", "· 如果先做了「多场导入」再做名单导入，会因为找不到学生而全部不匹配。"),
    ]
    r = 1
    for kind, text in lines:
        c = note.cell(row=r, column=1, value=text)
        if kind == "h":
            c.font = Font(name="微软雅黑", size=15, bold=True)
        elif kind == "b":
            c.font = Font(name="微软雅黑", size=11, bold=True, color="2B57B8")
        elif kind == "t":
            c.font = Font(name="微软雅黑", size=11, color="5C6370")
            c.alignment = Alignment(wrap_text=True, vertical="top")
        r += 1

    path = os.path.join(OUT, file_name)
    wb.save(path)
    return path, students


files = []
files.append(build("高一(1)班", "202611", 45, 101, "测试成绩表4-高一1班-45人-6场.xlsx"))
files.append(build("高一(4)班", "202614", 43, 202, "测试成绩表5-高一4班-43人-6场.xlsx"))
files.append(build("高二(1)班", "202721", 46, 303, "测试成绩表6-高二1班-46人-6场.xlsx"))

for p, st in files:
    print("saved", os.path.basename(p), os.path.getsize(p), "students", len(st))
print("exams:", [e["name"] for e in EXAMS])
