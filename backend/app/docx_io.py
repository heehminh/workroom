"""Word(.docx) 가져오기·내보내기.

- 가져오기: mammoth 로 docx → HTML. 그림은 base64 로 본문 안에 넣는다.
  정렬·글꼴·색 같은 세세한 모양은 가져오지 않는다 (편집기가 다루는 서식만).
- 내보내기: 편집기(TipTap)가 만든 HTML 을 python-docx 로 docx 로 만든다.
  편집기가 쓰는 태그만 다룬다: p, h1~h3, strong/em/u/s/mark/code/a/br, ul/ol/li, blockquote, pre, hr, img, table.
"""
import base64
import binascii
import io
import re
from dataclasses import dataclass, field
from html.parser import HTMLParser

import zipfile
from pathlib import Path

import docx
import mammoth
from docx import Document
from docx.opc.exceptions import PackageNotFoundError
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_COLOR_INDEX
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

KOREAN_FONT = "Malgun Gothic"
MONO_FONT = "Consolas"
MEMO_AUTHOR = "내 작업실"
MAX_IMAGE_WIDTH = Cm(16)  # A4 기본 여백 안쪽 폭


class DocxError(ValueError):
    """읽을 수 없는 docx"""


# ---------- 가져오기 ----------

# 편집기는 제목 1~3 만 쓰므로 4~6 은 제목 3 으로. 밑줄·형광펜은 mammoth 기본값으로는 버려져서 따로 연결한다.
_STYLE_MAP = """
p[style-name='Title'] => h1:fresh
p[style-name='Subtitle'] => h2:fresh
p[style-name='Heading 4'] => h3:fresh
p[style-name='Heading 5'] => h3:fresh
p[style-name='Heading 6'] => h3:fresh
p[style-name='Quote'] => blockquote > p:fresh
p[style-name='Intense Quote'] => blockquote > p:fresh
u => u
highlight => mark
"""


def docx_to_html(data: bytes) -> str:
    try:
        result = mammoth.convert_to_html(io.BytesIO(data), style_map=_STYLE_MAP)
    except Exception as e:  # zip 이 아니거나 word/document.xml 이 없는 경우 등
        raise DocxError("Word(.docx) 파일을 읽을 수 없습니다.") from e
    return result.value


# ---------- HTML 트리 ----------

_VOID = {"br", "img", "hr", "col", "input", "meta", "link", "wbr"}


@dataclass
class Node:
    tag: str
    attrs: dict[str, str] = field(default_factory=dict)
    children: list["Node | str"] = field(default_factory=list)


class _TreeBuilder(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.root = Node("root")
        self.stack = [self.root]

    def handle_starttag(self, tag, attrs):
        node = Node(tag, {k: v or "" for k, v in attrs})
        self.stack[-1].children.append(node)
        if tag not in _VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.stack[-1].children.append(Node(tag, {k: v or "" for k, v in attrs}))

    def handle_endtag(self, tag):
        # 짝이 안 맞는 닫는 태그는 가장 가까운 같은 태그까지 닫는다
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]
                return

    def handle_data(self, data):
        self.stack[-1].children.append(data)


def parse_html(html: str) -> Node:
    b = _TreeBuilder()
    b.feed(html)
    b.close()
    return b.root


# ---------- 내보내기 ----------

_BLOCK = {
    "p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "blockquote", "pre", "hr", "table", "img", "div",
    "details", "summary",  # 토글: 제목은 굵게, 내용은 펼친 채로
}
TOGGLE_MARK = "▸ "
_ALIGN = {
    "left": WD_ALIGN_PARAGRAPH.LEFT,
    "center": WD_ALIGN_PARAGRAPH.CENTER,
    "right": WD_ALIGN_PARAGRAPH.RIGHT,
    "justify": WD_ALIGN_PARAGRAPH.JUSTIFY,
}


def _set_east_asia_font(style_or_run, name: str) -> None:
    """한글 글꼴은 eastAsia 속성으로 따로 지정해야 적용된다."""
    rpr = style_or_run.element.get_or_add_rPr()
    fonts = rpr.find(qn("w:rFonts"))
    if fonts is None:
        fonts = OxmlElement("w:rFonts")
        rpr.insert(0, fonts)
    fonts.set(qn("w:eastAsia"), name)


def _align_of(node: Node):
    m = re.search(r"text-align:\s*(\w+)", node.attrs.get("style", ""))
    return _ALIGN.get(m.group(1)) if m else None


def _image_stream(src: str) -> io.BytesIO | None:
    m = re.match(r"data:image/[\w.+-]+;base64,(.*)", src, re.S)
    if not m:
        return None  # 바깥 주소 그림은 넣지 않는다 (내려받지 않음)
    try:
        return io.BytesIO(base64.b64decode(m.group(1)))
    except (binascii.Error, ValueError):
        return None


class _Writer:
    def __init__(self, doc) -> None:
        self.doc = doc
        # 표 칸은 빈 문단 하나를 갖고 태어나므로 첫 문단은 그것을 쓴다
        self.fresh_cells: set[int] = set()
        # 문서 메모 (<span data-memo-id data-memo>) → Word 메모. id → [메모 글, 붙은 run 들]
        self.memos: dict[str, tuple[str, list]] = {}

    # --- 문단 만들기 ---
    def new_paragraph(self, container, style: str | None = None):
        if id(container) in self.fresh_cells:
            self.fresh_cells.discard(id(container))
            p = container.paragraphs[0]
            if style:
                p.style = style
            return p
        return container.add_paragraph(style=style)

    # --- 블록 ---
    def blocks(self, container, nodes: list, quote: bool = False) -> None:
        inline_run: list = []

        def flush_inline():
            if any(not isinstance(n, str) or n.strip() for n in inline_run):
                p = self.new_paragraph(container, "Quote" if quote else None)
                self.inline(p, inline_run, {})
            inline_run.clear()

        for n in nodes:
            if isinstance(n, Node) and n.tag in _BLOCK:
                flush_inline()
                self.block(container, n, quote)
            else:
                inline_run.append(n)
        flush_inline()

    def block(self, container, n: Node, quote: bool) -> None:
        tag = n.tag
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            p = self.new_paragraph(container, f"Heading {min(int(tag[1]), 3)}")
            self._align(p, n)
            self.inline(p, n.children, {})
        elif tag == "p":
            p = self.new_paragraph(container, "Quote" if quote else None)
            self._align(p, n)
            self.inline(p, n.children, {})
        elif tag in ("ul", "ol"):
            self.list(container, n, 1)
        elif tag == "blockquote":
            self.blocks(container, n.children, quote=True)
        elif tag == "pre":
            p = self.new_paragraph(container)
            self._shade(p)
            text = "".join(_text(c) for c in n.children).rstrip("\n")
            for i, line in enumerate(text.split("\n")):
                run = p.add_run(line)
                run.font.name = MONO_FONT
                run.font.size = Pt(9.5)
                if i < text.count("\n"):
                    run.add_break()
        elif tag == "hr":
            self._rule(self.new_paragraph(container))
        elif tag == "img":
            p = self.new_paragraph(container)
            self._align(p, n)
            self.image(p, n)
        elif tag == "table":
            self.table(container, n)
        elif tag == "summary":  # 토글 제목 (내용은 이어서 그대로 나온다)
            p = self.new_paragraph(container, "Quote" if quote else None)
            self.run(p, TOGGLE_MARK, {"bold": True})
            self.inline(p, n.children, {"bold": True})
        else:  # div, details 등
            self.blocks(container, n.children, quote)

    def list(self, container, n: Node, level: int) -> None:
        kind = "List Number" if n.tag == "ol" else "List Bullet"
        style = kind if level == 1 else f"{kind} {min(level, 3)}"
        for li in n.children:
            if not isinstance(li, Node) or li.tag != "li":
                continue
            inline_run: list = []
            wrote = False

            def flush():
                nonlocal wrote
                if inline_run or not wrote:
                    self.inline(self.new_paragraph(container, style), inline_run, {})
                    wrote = True
                inline_run.clear()

            for c in li.children:
                if isinstance(c, Node) and c.tag in ("ul", "ol"):
                    if inline_run or not wrote:
                        flush()
                    self.list(container, c, level + 1)
                elif isinstance(c, Node) and c.tag == "p":
                    if inline_run:
                        flush()
                    p = self.new_paragraph(container, style if not wrote else None)
                    if wrote:  # 한 항목 안의 두 번째 문단은 들여쓰기만
                        p.paragraph_format.left_indent = Cm(0.63 * level)
                    self.inline(p, c.children, {})
                    wrote = True
                elif isinstance(c, str) and not c.strip():
                    continue
                else:
                    inline_run.append(c)
            if inline_run or not wrote:
                flush()

    def table(self, container, n: Node) -> None:
        rows = [tr for tr in _descendants(n, "tr")]
        if not rows:
            return
        # 칸 배치 (colspan/rowspan 고려)
        occupied: dict[tuple[int, int], bool] = {}
        placed = []  # (row, col, rowspan, colspan, node)
        ncols = 0
        for r, tr in enumerate(rows):
            c = 0
            for cell in tr.children:
                if not isinstance(cell, Node) or cell.tag not in ("td", "th"):
                    continue
                while occupied.get((r, c)):
                    c += 1
                rs = max(1, _int(cell.attrs.get("rowspan"), 1))
                cs = max(1, _int(cell.attrs.get("colspan"), 1))
                for dr in range(rs):
                    for dc in range(cs):
                        occupied[(r + dr, c + dc)] = True
                placed.append((r, c, rs, cs, cell))
                c += cs
                ncols = max(ncols, c)
        nrows = max([r + rs for r, _, rs, _, _ in placed] + [len(rows)])
        if ncols == 0:
            return
        if id(container) in self.fresh_cells:  # 표 칸 안의 표: 빈 문단은 그냥 둔다
            self.fresh_cells.discard(id(container))
        table = container.add_table(rows=nrows, cols=ncols)
        table.style = "Table Grid"
        for r, c, rs, cs, cell_node in placed:
            cell = table.cell(r, c)
            if rs > 1 or cs > 1:
                cell = cell.merge(table.cell(min(r + rs, nrows) - 1, min(c + cs, ncols) - 1))
            self.fresh_cells.add(id(cell))
            self.blocks(cell, cell_node.children)
            self.fresh_cells.discard(id(cell))
            if cell_node.tag == "th":
                self._shade_cell(cell)
                for p in cell.paragraphs:
                    for run in p.runs:
                        run.bold = True

    # --- 글자 ---
    def inline(self, p, nodes: list, fmt: dict) -> None:
        for n in nodes:
            if isinstance(n, str):
                text = re.sub(r"[ \t\r\n]+", " ", n)
                if text:
                    self.run(p, text, fmt)
                continue
            tag = n.tag
            if tag == "br":
                p.add_run().add_break()
            elif tag == "img":
                self.image(p, n)
            elif tag in ("strong", "b"):
                self.inline(p, n.children, {**fmt, "bold": True})
            elif tag in ("em", "i"):
                self.inline(p, n.children, {**fmt, "italic": True})
            elif tag == "u":
                self.inline(p, n.children, {**fmt, "underline": True})
            elif tag in ("s", "del", "strike"):
                self.inline(p, n.children, {**fmt, "strike": True})
            elif tag == "mark":
                self.inline(p, n.children, {**fmt, "highlight": True})
            elif tag == "code":
                self.inline(p, n.children, {**fmt, "code": True})
            elif n.attrs.get("data-memo-id"):
                memo = (n.attrs["data-memo-id"], n.attrs.get("data-memo") or "")
                self.inline(p, n.children, {**fmt, "memos": (*fmt.get("memos", ()), memo)})
            elif tag == "a" and n.attrs.get("href"):
                self.inline(p, n.children, {**fmt, "link": n.attrs["href"]})
            elif tag in _BLOCK:  # 글자 안에 블록이 섞여 온 경우: 글자로만 넣는다
                self.inline(p, n.children, fmt)
            else:  # span, sup 등 모르는 태그는 내용만
                self.inline(p, n.children, fmt)

    def run(self, p, text: str, fmt: dict):
        run = p.add_run(text)
        run.bold = fmt.get("bold") or None
        run.italic = fmt.get("italic") or None
        run.underline = True if fmt.get("underline") or fmt.get("link") else None
        run.font.strike = fmt.get("strike") or None
        if fmt.get("highlight"):
            run.font.highlight_color = WD_COLOR_INDEX.YELLOW
        if fmt.get("code"):
            run.font.name = MONO_FONT
        if fmt.get("link"):
            run.font.color.rgb = RGBColor(0x05, 0x63, 0xC1)
            self._wrap_hyperlink(p, run, fmt["link"])
        for memo_id, text in fmt.get("memos", ()):
            self.memos.setdefault(memo_id, (text, []))[1].append(run)
        return run

    def add_comments(self) -> None:
        """모은 메모를 Word 메모로. 메모가 붙은 첫 run 부터 마지막 run 까지가 범위"""
        for text, runs in self.memos.values():
            if runs:
                self.doc.add_comment(runs, text=text, author=MEMO_AUTHOR, initials="")

    def image(self, p, n: Node) -> None:
        stream = _image_stream(n.attrs.get("src", ""))
        try:
            if stream is None:
                raise ValueError
            shape = p.add_run().add_picture(stream)
        except Exception:  # webp·svg 등 Word 가 못 넣는 형식
            alt = n.attrs.get("alt") or "그림"
            p.add_run(f"[{alt}]").italic = True
            return
        if shape.width > MAX_IMAGE_WIDTH:
            ratio = MAX_IMAGE_WIDTH / shape.width
            shape.width = MAX_IMAGE_WIDTH
            shape.height = int(shape.height * ratio)

    # --- 모양 ---
    @staticmethod
    def _align(p, n: Node) -> None:
        a = _align_of(n)
        if a is not None:
            p.alignment = a

    @staticmethod
    def _wrap_hyperlink(p, run, url: str) -> None:
        r_id = p.part.relate_to(url, RT.HYPERLINK, is_external=True)
        link = OxmlElement("w:hyperlink")
        link.set(qn("r:id"), r_id)
        run._r.addprevious(link)
        link.append(run._r)

    @staticmethod
    def _shade(p) -> None:
        ppr = p._p.get_or_add_pPr()
        shd = OxmlElement("w:shd")
        shd.set(qn("w:val"), "clear")
        shd.set(qn("w:color"), "auto")
        shd.set(qn("w:fill"), "F1F3F6")
        ppr.append(shd)

    @staticmethod
    def _shade_cell(cell) -> None:
        tcpr = cell._tc.get_or_add_tcPr()
        shd = OxmlElement("w:shd")
        shd.set(qn("w:val"), "clear")
        shd.set(qn("w:color"), "auto")
        shd.set(qn("w:fill"), "F1F3F6")
        tcpr.append(shd)

    @staticmethod
    def _rule(p) -> None:
        ppr = p._p.get_or_add_pPr()
        bdr = OxmlElement("w:pBdr")
        bottom = OxmlElement("w:bottom")
        for k, v in (("val", "single"), ("sz", "6"), ("space", "1"), ("color", "BFBFBF")):
            bottom.set(qn(f"w:{k}"), v)
        bdr.append(bottom)
        ppr.append(bdr)


def _text(n) -> str:
    if isinstance(n, str):
        return n
    if n.tag == "br":
        return "\n"
    return "".join(_text(c) for c in n.children)


def _descendants(n: Node, tag: str):
    """n 아래의 tag 노드 (그 안의 중첩 표는 들어가지 않는다)"""
    for c in n.children:
        if not isinstance(c, Node):
            continue
        if c.tag == tag:
            yield c
        elif c.tag in ("thead", "tbody", "tfoot"):
            yield from _descendants(c, tag)


def _int(v: str | None, default: int) -> int:
    try:
        return int(v) if v else default
    except ValueError:
        return default


def _new_document():
    """python-docx 의 빈 문서 틀(default.docx)로 시작한다. 그 파일이 지워졌으면(문서 파일을 지우는 정리·보안
    프로그램 등) 같은 패키지에 XML 로 들어 있는 원본(default-docx-template 폴더)을 묶어서 쓴다."""
    try:
        return Document()
    except PackageNotFoundError:
        base = Path(docx.__file__).parent / "templates" / "default-docx-template"
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            for f in sorted(base.rglob("*")):
                if f.is_file():
                    z.write(f, f.relative_to(base).as_posix())
        buf.seek(0)
        return Document(buf)


def html_to_docx(html: str, title: str = "") -> bytes:
    doc = _new_document()
    for name in ("Normal", "Heading 1", "Heading 2", "Heading 3", "Quote", "List Bullet", "List Number", "Title"):
        _set_east_asia_font(doc.styles[name], KOREAN_FONT)
    doc.styles["Normal"].font.size = Pt(11)
    doc.core_properties.title = title
    writer = _Writer(doc)
    writer.blocks(doc, parse_html(html).children)
    writer.add_comments()
    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()
