#!/usr/bin/env python3
"""Turn dist-preview/ into one HTML page (title, fonts, inline CSS and JS) for a claude.ai preview link."""
import pathlib, re, sys
d = pathlib.Path(__file__).resolve().parent.parent / 'dist-preview'
css = ''.join(p.read_text() for p in (d / 'assets').glob('*.css'))
js = ''.join(p.read_text() for p in (d / 'assets').glob('*.js')).replace('</script', '<\\/script')
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else d / 'tendr-preview.html')
out.write_text(f'''<title>Tendr CRM Preview</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Urbanist:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>{css}</style>
<div id="root"><div class="boot"><span class="spinner" aria-label="Loading"></span></div></div>
<script type="module">{js}</script>
''')
print(out, out.stat().st_size // 1024, 'KB')
