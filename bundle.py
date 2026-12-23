"""Bundle the modular ABSU Attendance Order app into a single self-contained HTML file."""
from pathlib import Path

ROOT = Path(__file__).parent
OUT = ROOT / "dist" / "absu_attendance_order.html"
ARTIFACT = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
    "142a707f-6f23-4d68-830b-12d9a6ca7bf0/absu_attendance_order.html"
)

html = (ROOT / "index.html").read_text(encoding="utf-8")
css = (ROOT / "styles.css").read_text(encoding="utf-8")
data_js = (ROOT / "data.js").read_text(encoding="utf-8")
pdf_js = (ROOT / "pdf-export.js").read_text(encoding="utf-8")
app_js = (ROOT / "app.js").read_text(encoding="utf-8")

# Inline CSS and JS while keeping everything cleanly self-contained
bundled = html.replace(
    '<link rel="stylesheet" href="styles.css" />',
    f"<style>\n{css}\n</style>",
)
bundled = bundled.replace(
    '<script src="data.js"></script>\n  <script src="pdf-export.js"></script>\n  <script src="app.js"></script>',
    f"<script>\n{data_js}\n</script>\n<script>\n{pdf_js}\n</script>\n<script>\n{app_js}\n</script>",
)

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(bundled, encoding="utf-8")
ARTIFACT.write_text(bundled, encoding="utf-8")
print(f"Bundled {len(bundled)} bytes -> {OUT} and {ARTIFACT}")
