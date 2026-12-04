"""한/글(.hwpx, .hwp) 가져오기·내보내기. python-hwpx 를 쓴다 (한컴오피스 없이 동작).

- 가져오기: 문단·개요(제목)·글자 서식(굵게/기울임/밑줄/취소선/형광펜)·정렬·링크·글머리표/번호 목록·표(병합)·그림.
  .hwp(옛 형식)도 python-hwpx 가 HWPX 로 바꿔 읽는다. 글상자·도형·수식·머리말·각주는 가져오지 않는다.
- 내보내기: 편집기 HTML → .hwpx. 제목은 '개요' 스타일 대신 굵고 큰 글씨로 쓴다
  (개요 스타일은 한/글이 "1." "가." 같은 번호를 자동으로 붙여, 편집기에서 본 것과 달라지므로).
"""
import base64
import html as html_lib
import io
import struct
import zipfile

from hwpx import HwpxDocument, templates

from ._hwpx_skeleton import SKELETON
from .docx_io import _BLOCK, TOGGLE_MARK, Node, _align_of, _descendants, _image_stream, _int, _text, parse_html


class HwpxError(ValueError):
    """읽을 수 없는 한/글 파일"""


def _ensure_skeleton() -> None:
    """패키지의 Skeleton.hwpx 가 없어졌으면 코드에 넣어 둔 사본을 쓰게 한다."""
    try:
        templates.blank_document_bytes()
    except FileNotFoundError:
        templates.blank_document_bytes = lambda: SKELETON


# ---------- 가져오기 ----------

_MIME = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif", "bmp": "image/bmp"}
HWPUNIT_PER_PX = 75  # 1인치 = 7200 HWPUNIT = 96px


def _esc(s: str) -> str:
    return html_lib.escape(s, quote=True)


class _Reader:
    def __init__(self, doc: HwpxDocument, raw: bytes) -> None:
        self.doc = doc
        self.images: dict[str, tuple[str, str]] = {}  # item_id → (mime, href)
        for item in doc.media.images:
            fmt = (item.format or "").lower()
            if fmt in _MIME:
                self.images[item.item_id] = (_MIME[fmt], item.href)
        try:
            self.zip = zipfile.ZipFile(io.BytesIO(raw))
        except zipfile.BadZipFile:  # .hwp 는 zip 이 아니다 → 저장한 HWPX 바이트로 다시 연다
            self.zip = zipfile.ZipFile(io.BytesIO(doc.to_bytes()))

    def html(self) -> str:
        return self.blocks(self.doc.paragraphs)

    # --- 문단 묶음 (목록은 연속된 문단을 ul/ol 로 묶는다) ---
    def blocks(self, paragraphs) -> str:
        out: list[str] = []
        stack: list[tuple[str, int]] = []  # 열린 목록 (태그, 수준). 열린 목록마다 <li> 하나가 열려 있다

        for p in paragraphs:
            kind, level = self.list_info(p)
            if not kind:
                while stack:
                    out.append(f"</li></{stack.pop()[0]}>")
                out.extend(self.paragraph(p))
                continue
            tag = "ol" if kind == "NUMBER" else "ul"
            while stack and stack[-1][1] > level:
                out.append(f"</li></{stack.pop()[0]}>")
            if stack and stack[-1][1] == level:
                if stack[-1][0] == tag:
                    out.append("</li><li>")
                    out.extend(self.paragraph(p, in_list=True))
                    continue
                out.append(f"</li></{stack.pop()[0]}>")  # 같은 수준에서 종류가 바뀌면 새 목록
            while (stack[-1][1] if stack else 0) < level:
                depth = (stack[-1][1] if stack else 0) + 1
                out.append(f"<{tag}><li>")
                stack.append((tag, depth))
            out.extend(self.paragraph(p, in_list=True))
        while stack:
            out.append(f"</li></{stack.pop()[0]}>")
        return "".join(out)

    def list_info(self, p) -> tuple[str | None, int]:
        try:
            heading = self.doc.styles.paragraph_property(p.para_pr_id_ref).heading
        except Exception:
            return None, 0
        if heading is not None and heading.type in ("BULLET", "NUMBER"):
            return heading.type, min(int(heading.level or 0), 4) + 1
        return None, 0

    # --- 문단 하나 → 블록 여러 개 (표는 문단 안에 들어 있으므로 문단을 끊고 내보낸다) ---
    def paragraph(self, p, in_list: bool = False) -> list[str]:
        level = p.outline_level or 0
        tag = f"h{level}" if 1 <= level <= 3 and not in_list else "p"
        align = (p.alignment or "").upper()
        style = f' style="text-align: {align.lower()}"' if align in ("CENTER", "RIGHT") else ""

        links = []
        for link in p.hyperlinks:
            if link.url and link.offset is not None:
                links.append((link.offset, link.offset + len(link.text or ""), link.url))

        blocks: list[str] = []
        parts: list[str] = []
        pos = 0
        tables = iter(p.tables)
        pictures = iter(p.pictures)

        def flush():
            inner = "".join(parts)
            if inner.strip() or not blocks:
                blocks.append(f"<{tag}{style}>{inner}</{tag}>")
            parts.clear()

        for r in p.runs:
            kinds = r.content_kinds or frozenset()
            if "table" in kinds:
                if parts:
                    flush()
                tbl = next(tables, None)
                if tbl is not None:
                    blocks.append(self.table(tbl))
                continue
            if "picture" in kinds:
                pic = next(pictures, None)
                if pic is not None:
                    parts.append(self.picture(pic))
            t = r.text or ""
            if not t:
                continue
            parts.append(self.run_html(r, t, pos, links))
            pos += len(t)
        if parts or not blocks:
            flush()
        return blocks

    def run_html(self, r, t: str, start: int, links) -> str:
        # 링크 경계에서 자른다
        cuts = {0, len(t)}
        for a, b, _ in links:
            for x in (a - start, b - start):
                if 0 < x < len(t):
                    cuts.add(x)
        cuts = sorted(cuts)
        out = []
        for i in range(len(cuts) - 1):
            seg = t[cuts[i]:cuts[i + 1]]
            h = _esc(seg).replace("\n", "<br>").replace("\t", " ")
            if r.bold:
                h = f"<strong>{h}</strong>"
            if r.italic:
                h = f"<em>{h}</em>"
            if r.strike:
                h = f"<s>{h}</s>"
            if r.highlight and r.highlight.lower() not in ("none", "#ffffff", "#ffffffff"):
                h = f"<mark>{h}</mark>"
            url = next((u for a, b, u in links if a <= start + cuts[i] < b), None)
            if url:
                h = f'<a href="{_esc(url)}">{h}</a>'  # 링크의 밑줄은 다시 붙이지 않는다
            elif r.underline:
                h = f"<u>{h}</u>"
            out.append(h)
        return "".join(out)

    def picture(self, pic) -> str:
        info = self.images.get(pic.item_id)
        if not info:
            return ""
        mime, href = info
        try:
            data = self.zip.read(href)
        except KeyError:
            return ""
        return f'<img src="data:{mime};base64,{base64.b64encode(data).decode()}">'

    def table(self, tbl) -> str:
        rows: dict[int, list[str]] = {}
        for pos in tbl.iter_grid():
            if not pos.is_anchor:
                continue
            cell = pos.cell
            rs, cs = cell.span
            tag = "th" if getattr(cell, "is_header", False) else "td"
            attrs = (f' rowspan="{rs}"' if rs > 1 else "") + (f' colspan="{cs}"' if cs > 1 else "")
            inner = self.blocks(cell.paragraphs) or "<p></p>"
            rows.setdefault(pos.row, []).append(f"<{tag}{attrs}>{inner}</{tag}>")
        body = "".join(f"<tr>{''.join(rows[r])}</tr>" for r in sorted(rows))
        return f"<table><tbody>{body}</tbody></table>"


def hwpx_to_html(data: bytes) -> str:
    """.hwpx 또는 .hwp 바이트 → 편집기 HTML"""
    try:
        doc = HwpxDocument.open(data)
    except Exception as e:
        raise HwpxError("한/글 파일을 읽을 수 없습니다.") from e
    try:
        return _Reader(doc, data).html()
    finally:
        doc.close()


# ---------- 내보내기 ----------

HEADING_SIZE = {1: 20, 2: 16, 3: 13}
MAX_IMAGE_HWPUNIT = 42520  # 약 150mm (A4 본문 폭 안쪽)
LINK_COLOR = "#0563C1"
MONO_FONT = "D2Coding"


def _image_size(data: bytes) -> tuple[int, int] | None:
    """PNG·JPEG·GIF·BMP 의 픽셀 크기 (모르면 None)"""
    if data[:8] == b"\x89PNG\r\n\x1a\n" and len(data) >= 24:
        return struct.unpack(">II", data[16:24])
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return struct.unpack("<HH", data[6:10])
    if data[:2] == b"BM" and len(data) >= 26:
        w, h = struct.unpack("<ii", data[18:26])
        return abs(w), abs(h)
    if data[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(data):
            if data[i] != 0xFF:
                i += 1
                continue
            marker = data[i + 1]
            length = struct.unpack(">H", data[i + 2:i + 4])[0]
            if marker in (0xC0, 0xC1, 0xC2):
                h, w = struct.unpack(">HH", data[i + 5:i + 9])
                return w, h
            i += 2 + length
    return None


_FORMAT = {b"\x89PNG": "png", b"GIF8": "gif", b"\xff\xd8\xff": "jpg", b"BM": "bmp"}


def _image_format(data: bytes) -> str | None:
    return next((f for sig, f in _FORMAT.items() if data.startswith(sig)), None)


class _Writer:
    def __init__(self, doc: HwpxDocument) -> None:
        self.doc = doc
        self.fresh: dict[int, object] = {}  # 표 칸 id → 아직 안 쓴 첫 문단
        self._bullet = None

    # --- 문단 ---
    def new_paragraph(self, container):
        first = self.fresh.pop(id(container), None)
        if first is not None:
            return first
        if container is self.doc:
            return self.doc.add_paragraph("", include_run=False)
        return container.add_paragraph("")

    def blocks(self, container, nodes, quote: bool = False, list_ctx=None) -> None:
        inline: list = []

        def flush():
            if any(not isinstance(n, str) or n.strip() for n in inline):
                p = self.new_paragraph(container)
                self._quote(p, quote)
                self.inline(p, inline, {})
            inline.clear()

        for n in nodes:
            if isinstance(n, Node) and n.tag in _BLOCK:
                flush()
                self.block(container, n, quote)
            else:
                inline.append(n)
        flush()

    def block(self, container, n: Node, quote: bool) -> None:
        tag = n.tag
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            level = min(int(tag[1]), 3)
            p = self.new_paragraph(container)
            self._align(p, n)
            self.inline(p, n.children, {"bold": True, "size": HEADING_SIZE[level]})
        elif tag == "p":
            p = self.new_paragraph(container)
            self._align(p, n)
            self._quote(p, quote)
            self.inline(p, n.children, {})
        elif tag in ("ul", "ol"):
            self.list(container, n, 1)
        elif tag == "blockquote":
            self.blocks(container, n.children, quote=True)
        elif tag == "pre":
            text = "".join(_text(c) for c in n.children).rstrip("\n")
            for line in text.split("\n"):
                p = self.new_paragraph(container)
                p.add_run(line or " ", font=MONO_FONT)
        elif tag == "hr":
            p = self.new_paragraph(container)
            p.alignment = "CENTER"
            p.add_run("─" * 30, color="#BFBFBF")
        elif tag == "img":
            p = self.new_paragraph(container)
            self._align(p, n)
            self.image(p, n)
        elif tag == "table":
            self.table(container, n)
        elif tag == "summary":  # 토글 제목 (내용은 이어서 그대로 나온다)
            p = self.new_paragraph(container)
            self._quote(p, quote)
            self.inline(p, [TOGGLE_MARK, *n.children], {"bold": True})
        else:  # div, details 등
            self.blocks(container, n.children, quote)

    def list(self, container, n: Node, level: int) -> None:
        ordered = n.tag == "ol"
        head = self.doc.styles.add_numbering() if ordered else self.bullet()
        for li in n.children:
            if not isinstance(li, Node) or li.tag != "li":
                continue
            inline: list = []
            wrote = False

            def flush():
                nonlocal wrote
                p = self.new_paragraph(container)
                if ordered:
                    p.set_numbering(head, level=min(level, 10))
                else:
                    p.set_bullet(head, level=min(level, 10))
                self.inline(p, inline, {})
                inline.clear()
                wrote = True

            for c in li.children:
                if isinstance(c, Node) and c.tag in ("ul", "ol"):
                    if inline or not wrote:
                        flush()
                    self.list(container, c, level + 1)
                elif isinstance(c, Node) and c.tag == "p":
                    if inline:
                        flush()
                    if wrote:  # 한 항목의 두 번째 문단: 머리 기호 없이
                        p = self.new_paragraph(container)
                        self.inline(p, c.children, {})
                    else:
                        inline.extend(c.children)
                        flush()
                elif isinstance(c, str) and not c.strip():
                    continue
                else:
                    inline.append(c)
            if inline or not wrote:
                flush()

    def bullet(self):
        if self._bullet is None:
            self._bullet = self.doc.styles.ensure_bullet("●")
        return self._bullet

    def table(self, container, n: Node) -> None:
        rows = list(_descendants(n, "tr"))
        occupied: set[tuple[int, int]] = set()
        placed = []
        ncols = 0
        for r, tr in enumerate(rows):
            c = 0
            for cell in tr.children:
                if not isinstance(cell, Node) or cell.tag not in ("td", "th"):
                    continue
                while (r, c) in occupied:
                    c += 1
                rs = max(1, _int(cell.attrs.get("rowspan"), 1))
                cs = max(1, _int(cell.attrs.get("colspan"), 1))
                occupied.update((r + dr, c + dc) for dr in range(rs) for dc in range(cs))
                placed.append((r, c, rs, cs, cell))
                c += cs
                ncols = max(ncols, c)
        if not placed or not ncols:
            return
        nrows = max(r + rs for r, _, rs, _, _ in placed)
        self.fresh.pop(id(container), None)  # 칸 안 표: 칸의 빈 첫 문단은 그대로 둔다
        if container is self.doc:
            tbl = self.doc.add_table(nrows, ncols)
        else:
            tbl = container.add_table(nrows, ncols)
        for r, c, rs, cs, _ in placed:
            if rs > 1 or cs > 1:
                tbl.merge_cells(r, c, min(r + rs, nrows) - 1, min(c + cs, ncols) - 1)
        for r, c, _, _, cell_node in placed:
            cell = tbl.cell(r, c)
            self.fresh[id(cell)] = cell.paragraphs[0]
            if cell_node.tag == "th":
                self._th(cell, cell_node)
            else:
                self.blocks(cell, cell_node.children)
            self.fresh.pop(id(cell), None)

    def _th(self, cell, node: Node) -> None:
        """머리글 칸은 굵게"""
        bold = Node("strong", children=node.children)
        has_block = any(isinstance(c, Node) and c.tag in _BLOCK for c in node.children)
        if has_block:
            for c in node.children:
                if isinstance(c, Node) and c.tag == "p":
                    c.children = [Node("strong", children=c.children)]
            self.blocks(cell, node.children)
        else:
            self.blocks(cell, [bold])

    # --- 글자 ---
    def inline(self, p, nodes, fmt: dict) -> None:
        for n in nodes:
            if isinstance(n, str):
                text = " ".join(n.replace("\xa0", " ").split(" ")) if n else ""
                text = text.replace("\r", "").replace("\n", " ")
                if text:
                    self.run(p, text, fmt)
                continue
            tag = n.tag
            if tag == "br":
                self.run(p, "\n", fmt)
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
                self.inline(p, n.children, {**fmt, "highlight": "#FFFF00"})
            elif tag == "code":
                self.inline(p, n.children, {**fmt, "font": MONO_FONT})
            elif tag == "a" and n.attrs.get("href"):
                self.link(p, n.attrs["href"], _text(n), fmt)
            else:
                self.inline(p, n.children, fmt)

    def _run_kwargs(self, fmt: dict) -> dict:
        return {k: v for k, v in fmt.items() if k in ("bold", "italic", "underline", "strike", "highlight", "font", "size", "color") and v}

    def run(self, p, text: str, fmt: dict) -> None:
        if "\n" in text:  # 줄 바꿈: 같은 문단 안에서
            lines = text.split("\n")
            for i, line in enumerate(lines):
                if line:
                    p.add_run(line, **self._run_kwargs(fmt))
                if i < len(lines) - 1:
                    p.add_run("\n", expand_special_characters=True, **self._run_kwargs(fmt))
            return
        p.add_run(text, **self._run_kwargs(fmt))

    def link(self, p, url: str, text: str, fmt: dict) -> None:
        text = " ".join(text.split()) or url
        char = self.doc.styles.ensure_run(**{**self._run_kwargs(fmt), "underline": True, "color": LINK_COLOR})
        p.add_hyperlink(url, text, char_pr_id_ref=char)
        # 링크 다음 글자가 링크 서식을 이어받지 않도록 빈 보통 런으로 끊는다
        p.add_run("", **self._run_kwargs(fmt))

    def image(self, p, n: Node) -> None:
        stream = _image_stream(n.attrs.get("src", ""))
        data = stream.getvalue() if stream else b""
        fmt = _image_format(data) if data else None
        size = _image_size(data) if fmt else None
        if not fmt or not size or not all(size):
            alt = n.attrs.get("alt") or "그림"
            p.add_run(f"[{alt}]", italic=True)
            return
        w, h = size[0] * HWPUNIT_PER_PX, size[1] * HWPUNIT_PER_PX
        if w > MAX_IMAGE_HWPUNIT:
            h = int(h * MAX_IMAGE_HWPUNIT / w)
            w = MAX_IMAGE_HWPUNIT
        item = self.doc.media.add_image(data, fmt)
        p.add_picture(item, width=int(w), height=int(h))

    # --- 모양 ---
    @staticmethod
    def _align(p, n: Node) -> None:
        a = _align_of(n)
        names = {0: "LEFT", 1: "CENTER", 2: "RIGHT", 3: "JUSTIFY"}
        if a is not None:
            p.alignment = names.get(int(a), "LEFT")

    @staticmethod
    def _quote(p, quote: bool) -> None:
        if quote:
            p.indent_left_mm = 10


def html_to_hwpx(html: str, title: str = "") -> bytes:
    _ensure_skeleton()
    doc = HwpxDocument.new(inherit_style=False)
    try:
        if title:
            try:
                doc.package.set_document_metadata(title=title)
            except Exception:
                pass  # 제목 메타데이터는 없어도 된다
        writer = _Writer(doc)
        if doc.paragraphs and not (doc.paragraphs[0].text or "").strip():
            writer.fresh[id(doc)] = doc.paragraphs[0]  # 빈 문서의 첫 줄(구역 설정을 담은 문단)부터 쓴다
        writer.blocks(doc, parse_html(html).children)
        return doc.to_bytes()
    finally:
        doc.close()
