#!/usr/bin/env python3
"""生成 static/logo.svg：三条旋臂围着亮核的小星系（原创图形）。"""
import math, os, random

C, ARMS = 512, [("a", "#ffc2a1", "#f0784f", 90), ("b", "#ffffff", "#9fe8df", 210), ("c", "#b9ccff", "#4d6bfe", 330)]


def arm(phase):
    """对数螺线，中段粗、两头尖。"""
    outer, inner, n = [], [], 90
    for i in range(n + 1):
        u = i / n
        t = u * 3.55
        r = 66 * math.exp(0.47 * t)
        a = math.radians(phase) + t
        w = 100 * math.sin(math.pi * min(1, u * 0.93 + 0.07)) ** 0.9 * (1 - u * 0.36)
        for side, out in ((1, outer), (-1, inner)):
            rr = r + side * w / 2
            out.append(f"{C + rr * math.cos(a):.1f},{C + rr * math.sin(a):.1f}")
    return "M" + " L".join(outer + inner[::-1]) + "Z"


random.seed(7)
stars = []
while len(stars) < 16:
    x, y = random.uniform(170, 854), random.uniform(170, 854)
    if math.hypot(x - C, y - C) > 300:
        stars.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{random.choice((4, 5, 7))}" fill="#fff" opacity="{random.uniform(.25, .7):.2f}"/>')

grads = "".join(f'<linearGradient id="{k}" gradientUnits="userSpaceOnUse" x1="512" y1="512" x2="{C + 380 * math.cos(math.radians(p + 170)):.0f}" '
                f'y2="{C + 380 * math.sin(math.radians(p + 170)):.0f}"><stop offset="0" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient>'
                for k, c1, c2, p in ARMS)
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#232058"/><stop offset="1" stop-color="#080b1f"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".35" stop-color="#c9c4ff" stop-opacity=".35"/><stop offset="1" stop-color="#8f86ff" stop-opacity="0"/></radialGradient>
{grads}
</defs>
<rect x="100" y="100" width="824" height="824" rx="186" fill="url(#bg)"/>
{"".join(stars)}
<g>{"".join(f'<path d="{arm(p)}" fill="url(#{k})"/>' for k, _, _, p in ARMS)}</g>
<circle cx="512" cy="512" r="190" fill="url(#glow)"/>
<circle cx="512" cy="512" r="54" fill="#fff"/>
</svg>
'''
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "static", "logo.svg"), "w") as f:
    f.write(svg)
