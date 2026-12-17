#!/usr/bin/env python3
"""Pre-generates Panopti's token artwork and catalogue for the Cloudflare worker.

    python3 build.py

The class version drew each token's SVG on request (/art/<token>.svg in app.py). Here the
44 pictures are written once, into public/art/, so the assets binding serves them as plain
files and the worker never runs for them. The same run writes src/catalog.json, which holds
everything else the worker needs from the catalogue: the collections, each token's price and
signals, the large-view details, and the digest printed on each card.

Both come from build/catalog.py, which is the class version's catalog.py, unchanged. Because
the pictures and the printed digests are produced by the same code in the same run, the hash
on a card is always the digest its picture was drawn from. Rerun this after changing
build/catalog.py, then deploy.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "build"))

import catalog  # noqa: E402  (build/catalog.py)

ART_DIR = os.path.join(HERE, "public", "art")
OUT_JSON = os.path.join(HERE, "src", "catalog.json")


def main():
    os.makedirs(ART_DIR, exist_ok=True)
    for name in os.listdir(ART_DIR):
        if name.endswith(".svg"):
            os.remove(os.path.join(ART_DIR, name))

    for tid in catalog.PRODUCTS:
        with open(os.path.join(ART_DIR, tid + ".svg"), "w", encoding="utf-8") as fh:
            fh.write(catalog.art_svg(tid))

    products = {}
    for tid, p in catalog.PRODUCTS.items():
        products[tid] = {"n": p["n"], "p": p["p"], "b": p["b"], "sig": p["sig"],
                         "coll": p["coll"], "coll_name": p["coll_name"], "e": p.get("e"),
                         "hash_short": catalog.token_hash_short(tid)}

    data = {
        "collections": catalog.catalog_payload(),
        "products": products,
        "details": {tid: catalog.token_detail(tid) for tid in catalog.PRODUCTS},
    }
    with open(OUT_JSON, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=1)
        fh.write("\n")

    shorts = [catalog.token_hash_short(t) for t in catalog.PRODUCTS]
    print("wrote %d SVGs to public/art/ and src/catalog.json; %d tokens, %d distinct digests"
          % (len(catalog.PRODUCTS), len(shorts), len(set(shorts))))


if __name__ == "__main__":
    main()
