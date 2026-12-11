"""Packs the Tiny Swords frames the game uses into static/art/ (atlases + art.json).

    cd teaching/api-siege && uv run --with pillow python tools/pack_art.py

Reads only assets-src/tiny-swords-free and assets-src/tiny-swords-old-cc0. Each frame is
trimmed to its visible pixels; art.json keeps where it sat in the original frame, so
animations stay aligned. The free pack must not be redistributed: static/art is served
from the Mac during the lesson only and is not published anywhere.
"""

import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
FREE = ROOT / "assets-src/tiny-swords-free/Tiny Swords (Free Pack)"
OLD = ROOT / "assets-src/tiny-swords-old-cc0/Tiny Swords (Update 010)"
OUT = ROOT / "static/art"

SKINS = {"blue": "Blue", "red": "Red"}       # team A = blue, team B = red; neutral buildings are black


def row_frames(path, fw, fh, row=0, count=None):
    im = Image.open(path).convert("RGBA")
    cols = im.width // fw
    frames = []
    for c in range(cols):
        cell = im.crop((c * fw, row * fh, (c + 1) * fw, (row + 1) * fh))
        if cell.getbbox() is None:
            break
        frames.append(cell)
        if count and len(frames) == count:
            break
    return frames, fw, fh


def strip(path, size=None):
    im = Image.open(path)
    fh = im.height
    fw = size or fh
    return row_frames(path, fw, fh)


# ---------------------------------------------------------------- heroes
def free_unit(colour, unit, files, size=192):
    base = FREE / f"Units/{colour} Units/{unit}"
    return {act: strip(base / f, size) for act, f in files.items()}


def hero_sources(colour):
    c = colour
    out = {
        "warrior": free_unit(c, "Warrior", {"idle": "Warrior_Idle.png", "run": "Warrior_Run.png",
                                            "attack": "Warrior_Attack1.png"}),
        "archer": free_unit(c, "Archer", {"idle": "Archer_Idle.png", "run": "Archer_Run.png",
                                          "attack": "Archer_Shoot.png"}),
        "lancer": free_unit(c, "Lancer", {"idle": "Lancer_Idle.png", "run": "Lancer_Run.png",
                                          "attack": "Lancer_Right_Attack.png"}, size=320),
        "monk": free_unit(c, "Monk", {"idle": "Idle.png", "run": "Run.png", "attack": "Heal.png"}),
    }
    for tool in ("Axe", "Hammer", "Pickaxe", "Knife"):
        out["pawn_" + tool.lower()] = free_unit(c, "Pawn", {
            "idle": f"Pawn_Idle {tool}.png", "run": f"Pawn_Run {tool}.png", "attack": f"Pawn_Interact {tool}.png"})
    g = OLD / "Factions/Goblins/Troops"
    torch = g / f"Torch/{c}/Torch_{c}.png"
    out["torch"] = {"idle": row_frames(torch, 192, 192, 0), "run": row_frames(torch, 192, 192, 1),
                    "attack": row_frames(torch, 192, 192, 2)}
    tnt = g / f"TNT/{c}/TNT_{c}.png"
    out["tnt"] = {"idle": row_frames(tnt, 192, 192, 0), "run": row_frames(tnt, 192, 192, 1),
                  "attack": row_frames(tnt, 192, 192, 2)}
    barrel = g / f"Barrel/{c}/Barrel_{c}.png"
    closed, fw, fh = row_frames(barrel, 128, 128, 0, 1)
    peek, _, _ = row_frames(barrel, 128, 128, 1)
    hop, _, _ = row_frames(barrel, 128, 128, 3)
    lit, _, _ = row_frames(barrel, 128, 128, 4)
    boom, _, _ = row_frames(barrel, 128, 128, 5)
    out["barrel"] = {"idle": (closed * 4 + peek, fw, fh), "run": (hop, fw, fh), "attack": (lit + boom, fw, fh)}
    out["monk"]["effect"] = strip(FREE / f"Units/{c} Units/Monk/Heal_Effect.png")
    out["archer"]["arrow"] = strip(FREE / f"Units/{c} Units/Archer/Arrow.png")
    return out


FPS = {"idle": 8, "run": 10, "attack": 12, "effect": 14, "arrow": 1}
HERO_FPS = {("lancer", "attack"): 7, ("pawn_hammer", "attack"): 8, ("monk", "attack"): 16, ("barrel", "idle"): 6}

BUILDINGS = {"castle": "Castle.png", "barracks": "Barracks.png", "archery": "Archery.png",
             "tower": "Tower.png", "monastery": "Monastery.png"}


# ---------------------------------------------------------------- packing
class Atlas:
    def __init__(self, name, width=2048):
        self.name, self.width = name, width
        self.items = []          # (key, index, image)

    def add(self, key, i, im):
        self.items.append((key, i, im))

    def build(self):
        order = sorted(range(len(self.items)), key=lambda k: -self.items[k][2].height)
        x = y = shelf = 0
        pos = {}
        for k in order:
            im = self.items[k][2]
            if x + im.width > self.width:
                x, y, shelf = 0, y + shelf + 2, 0
            pos[k] = (x, y)
            x += im.width + 2
            shelf = max(shelf, im.height)
        sheet = Image.new("RGBA", (self.width, y + shelf), (0, 0, 0, 0))
        for k, (px, py) in pos.items():
            sheet.paste(self.items[k][2], (px, py))
        return sheet, {k: pos[k] for k in pos}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    anims = {}
    atlases = {}

    def put(atlas, key, frames, fw, fh, fps, anchor=None):
        rows = []
        for i, fr in enumerate(frames):
            bb = fr.getbbox() or (0, 0, 1, 1)
            atlas.add(key, i, fr.crop(bb))
            rows.append([0, 0, bb[2] - bb[0], bb[3] - bb[1], bb[0], bb[1]])
        anims[key] = {"sheet": atlas.name, "fw": fw, "fh": fh, "fps": fps, "frames": rows}
        if anchor:
            anims[key]["ax"], anims[key]["ay"] = anchor

    for skin, colour in SKINS.items():
        at = Atlas(skin)
        atlases[skin] = at
        for hero, acts in hero_sources(colour).items():
            idle, fw, fh = acts["idle"]
            bb = idle[0].getbbox()
            anchor = (fw / 2, bb[3])                         # frame centre, feet of the first idle frame
            for act, (frames, w, h) in acts.items():
                fps = HERO_FPS.get((hero, act), FPS[act])
                put(at, f"{hero}.{act}.{skin}", frames, w, h, fps, anchor if act in ("idle", "run", "attack") else None)
        for b, f in BUILDINGS.items():
            im = Image.open(FREE / f"Buildings/{colour} Buildings/{f}").convert("RGBA")
            put(at, f"bld.{b}.{skin}", [im], im.width, im.height, 1)

    world = Atlas("world")
    atlases["world"] = world
    for b, f in BUILDINGS.items():
        im = Image.open(FREE / f"Buildings/Black Buildings/{f}").convert("RGBA")
        put(world, f"bld.{b}.black", [im], im.width, im.height, 1)
    put(world, "fx.explosion", *strip(OLD / "Effects/Explosion/Explosions.png"), 14)
    put(world, "fx.fire", *strip(OLD / "Effects/Fire/Fire.png"), 10)
    put(world, "fx.dust", *strip(FREE / "Particle FX/Dust_01.png"), 12)
    put(world, "fx.spark", *strip(FREE / "Particle FX/Explosion_01.png"), 16)
    put(world, "fx.dynamite", *strip(OLD / "Factions/Goblins/Troops/TNT/Dynamite/Dynamite.png"), 12)
    tiles = Image.open(FREE / "Terrain/Tileset/Tilemap_color1.png").convert("RGBA")
    grass = [tiles.crop((c * 64, r * 64, c * 64 + 64, r * 64 + 64)) for r in range(3) for c in range(3)]
    for i, t in enumerate(grass):
        world.add("tile.grass", i, t)
    anims["tile.grass"] = {"sheet": "world", "fw": 64, "fh": 64, "fps": 1,
                           "frames": [[0, 0, 64, 64, 0, 0] for _ in grass]}
    water = Image.open(FREE / "Terrain/Tileset/Water Background color.png").convert("RGBA")
    anims["water"] = {"color": "#%02x%02x%02x" % water.getpixel((32, 32))[:3]}
    foam, fw, fh = strip(FREE / "Terrain/Tileset/Water Foam.png", 192)
    put(world, "deco.foam", foam[:1], fw, fh, 1)
    deco = {
        "deco.tree1": (FREE / "Terrain/Resources/Wood/Trees/Tree1.png", 192),
        "deco.tree2": (FREE / "Terrain/Resources/Wood/Trees/Tree2.png", 192),
        "deco.tree3": (FREE / "Terrain/Resources/Wood/Trees/Tree3.png", 192),
        "deco.bush": (FREE / "Terrain/Decorations/Bushes/Bushe1.png", 128),
        "deco.bush2": (FREE / "Terrain/Decorations/Bushes/Bushe2.png", 128),
    }
    for key, (p, size) in deco.items():
        frames, w, h = strip(p, size)
        put(world, key, frames[:1], w, h, 1)
    for i in range(1, 5):
        im = Image.open(FREE / f"Terrain/Decorations/Rocks/Rock{i}.png").convert("RGBA")
        put(world, f"deco.rock{i}", [im], im.width, im.height, 1)
    sheep, w, h = strip(FREE / "Terrain/Resources/Meat/Sheep/Sheep_Idle.png", 128)
    put(world, "deco.sheep", sheep, w, h, 6)

    sheets = {}
    for name, at in atlases.items():
        img, pos = at.build()
        img.save(OUT / f"{name}.png", optimize=True)
        sheets[name] = f"{name}.png"
        for k, (key, i, _) in enumerate(at.items):
            anims[key]["frames"][i][0], anims[key]["frames"][i][1] = pos[k]
        print(f"{name}.png {img.width}x{img.height} {(OUT / f'{name}.png').stat().st_size // 1024} KB")
    (OUT / "art.json").write_text(json.dumps({"sheets": sheets, "anims": anims}, separators=(",", ":")))
    (OUT / "LICENSE.txt").write_text(
        "Art: Tiny Swords by Pixel Frog (pixelfrog-assets.itch.io).\n"
        "Units, buildings, terrain and some effects come from the Tiny Swords free pack: use in this game only,\n"
        "served from the teacher's Mac during the lesson. Do not redistribute or publish these files.\n"
        "Goblins (Torch, TNT, Barrel), the big explosion and fire come from the older CC0 Tiny Swords release.\n")
    print(len(anims), "animations")
    pack_ui()


# Pieces for the end-of-match animations (static/js/endfx.js): the team ribbons, the cream scroll,
# the dark panel with gold corners and the two hanging flags. Kept as whole sheets (nine-slice cells
# are 64/128 px), except the flags, cut from the store-page ribbon sheets.
UI = FREE / "UI Elements"


def pack_ui():
    out = OUT / "ui"
    out.mkdir(parents=True, exist_ok=True)
    whole = {
        "ribbons.png": UI / "UI Elements/Ribbons/BigRibbons.png",
        "scroll.png": UI / "UI Elements/Banners/Banner.png",
        "slate.png": UI / "UI Elements/Papers/SpecialPaper.png",
    }
    for name, src in whole.items():
        Image.open(src).convert("RGBA").save(out / name, optimize=True)
    for team, colour in (("blue", "Blue"), ("red", "Red")):
        im = Image.open(UI / f"UI Banners from the store page/Ribbons/Ribbon_{colour}.png").convert("RGBA")
        im.crop((51, 448, 141, 555)).save(out / f"flag-{team}.png", optimize=True)
    print("ui:", ", ".join(sorted(p.name for p in out.iterdir())))


if __name__ == "__main__":
    main()
