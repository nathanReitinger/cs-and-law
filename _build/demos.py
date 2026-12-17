"""The demo pages that run on this site: Pass-the-Ball and Hello, localhost.

The classroom apps (pizza poll, Panopti, Group Python lab, class poll) are
hosted websites; their code is in ../hosted/. Imported by build.py.
"""


def pages(C, D):
    import demos_static
    return demos_static.pages(C, D)
