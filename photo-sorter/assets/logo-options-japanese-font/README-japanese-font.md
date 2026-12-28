# Tessavue Japanese font logos

4 variants: 1 Mincho Enso (Shippori Mincho / Zen Old Mincho), 2 Brush Sumi-e Torii (Yuji Syuku / Kaisei Decol), 3 Gothic Origami (Zen Kaku Gothic New / Noto Sans JP), 4 Zen Sakura (Zen Old Mincho, wide tracking). All with vertical テッサビュー.

Fonts are free Google Fonts under SIL Open Font License (OFL): Noto Serif JP, Noto Sans JP, Shippori Mincho, Zen Old Mincho, Zen Kaku Gothic New, Yuji Syuku, Kaisei Decol. OFL allows commercial use and embedding; do not sell the font files alone.

## CSP proposal (not applied)
Current CSP: font-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' https://www.gstatic.com
To load Google Fonts CSS + files, update every page meta CSP to:
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com;
Then add <link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@700&family=Zen+Old+Mincho&family=Noto+Serif+JP:wght@700&family=Noto+Sans+JP:wght@400;700&family=Yuji+Syuku&display=swap" rel="stylesheet">
Privacy note: Google Fonts CDN sends visitor IP to Google. Privacy-promise-safe alternative: self-host subset WOFF2 (OFL allows) under assets/fonts/ — then font-src 'self' unchanged. Recommended for Tessavue.
SVG text is live text (not outlined); outline/convert to paths in a vector editor before final trademark/print use so it renders without the font.
