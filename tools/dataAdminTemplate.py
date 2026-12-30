#!/usr/bin/env python3
"""OSMBC data admin template: bulk corrections through the blogSync API.

Overview and safety rules: docs/API.md, "Bulk corrections through the API".

Goal: walk a range of WN issues, look at every article's markdown across
every language, and patch the ones that need an automated fix - the shape
most bulk content-cleanup jobs need (e.g. "find and fix a markdown pattern
Hugo chokes on but osmbc itself tolerates", across the whole archive).

    for each WN blog in [--min-blog-number .. --max-blog-number]:
        GET  /api/blogSync/<key>/<blog>              (one call per blog -
             already returns every article with EVERY language's
             markdown<LANG> field, no per-language call needed)
            for each article:
                for each markdown<LANG> field:
                    inspect it, decide the fixed text (compute_patches)
        POST /api/blogSync/<key>/<blog>/apply         (only if anything
             needed a patch for this blog)

Every write is attributed to whatever value your own API key is configured
with (its name in `apiKeys` doubles as yours, see docs/API.md) - that's
your "signature" in the changes-log audit trail, automatic, nothing this
script has to add itself.

The included compute_patches() is a real, runnable example (an osmbc-
tolerated-but-Hugo-rejected markdown pattern: a link target accidentally
wrapped in doubled parens, `](( url ))` instead of `](url)`) - copy its
shape for whatever pattern your own job needs to find/fix.

Setup: ask whoever manages the target OSMBC instance's config for a
dedicated API key, added to that instance's `apiKeys` config with the
right `sync` and a NAME-SHAPED name of your choosing rather than a
free-text description - that name becomes both your login and your name in the changes-log audit
trail:
  apiKeys:
    <your-key>: { name: dataAdmin-<you>, allow: [sync] }

Usage:
  pip install requests   # the only non-stdlib dependency
  python3 tools/dataAdminTemplate.py \\
      --remote-url https://osmbc.example.com --api-key <your-key> \\
      --min-blog-number 300 --max-blog-number 320   # dry-run, prints the plan per blog
  python3 tools/dataAdminTemplate.py ... --commit          # actually writes

The API key may also come from the OSMBC_BLOGSYNC_APIKEY environment
variable instead of --api-key, so it stays out of the shell history and
the process list (ps / /proc):
  read -rs OSMBC_BLOGSYNC_APIKEY && export OSMBC_BLOGSYNC_APIKEY
then run without --api-key. An explicit --api-key still wins if both are set.

Add --insecure ONLY when --remote-url points at a local dev server with a
self-signed cert - never for a real remote, it disables TLS verification
(mirrors syncBlog.js's own --insecure flag, same caveat). The script refuses
--insecure unless the remote host resolves to a loopback or private LAN
address only. For a locally generated CA (e.g. mkcert), prefer
REQUESTS_CA_BUNDLE=<rootCA.pem> over --insecure.
"""

import argparse
import ipaddress
import json
import os
import re
import socket
import sys
from urllib.parse import quote, urlparse

import requests

# Matches a markdown link whose target got accidentally double-wrapped in
# parens, e.g. "[some text]((https://example.org/page))" instead of the
# correct "[some text](https://example.org/page)" - a real class of markdown
# issue osmbc's own editor tolerates but a stricter renderer (Hugo) does
# not. Adapt this pattern (and DOUBLE_PAREN_LINK_FIX below) to whatever your
# own job actually needs to find - this is here as a concrete, runnable
# illustration of the shape, not a claim that it covers every real case.
DOUBLE_PAREN_LINK = re.compile(r"\]\(\((https?://[^()]+)\)\)")


def fix_double_paren_links(markdown):
    """Returns (new_text, changed) - the example transformation."""
    new_text = DOUBLE_PAREN_LINK.sub(r"](\1)", markdown)
    return new_text, new_text != markdown


def blog_sync_urls(remote_url, api_key, rest):
    """The API key is part of the URL path. Returns (url, shown_url): url
    for the request, shown_url (key masked as ***) for anything printed or
    raised, so error output can be shared without leaking the key."""
    base = f"{remote_url.rstrip('/')}/api/blogSync/"
    return base + quote(api_key, safe='') + rest, base + "***" + rest


def fetch_remote_blog(remote_url, api_key, blog_name, verify):
    """GET one blog + all its articles as raw JSON - EVERY article already
    carries every configured language's markdown<LANG> field, so this is
    the only network call needed per blog, however many languages you loop
    over below.

    Response shape: {"blog": {...}, "articles": [...], "trackedFields": [...],
    ...} - see docs/API.md `GET /api/blogSync/:apiKey/:blog_id`. An article
    field OSMBC has no value for comes back as "" (never omitted) - that
    sentinel is what setAndSave's own optimistic-concurrency check expects
    as "caller correctly believes there is no prior value", so treat a
    missing/empty field as "" too when building `old`, not None/absent.
    """
    url, shown_url = blog_sync_urls(remote_url, api_key, f"/{quote(blog_name, safe='')}")
    response = requests.get(url, verify=verify, timeout=30)
    if response.status_code == 404:
        return None  # no such blog - the range below is generated numerically, gaps are expected
    if response.status_code != 200:
        raise RuntimeError(f"GET {shown_url} -> HTTP {response.status_code}: {response.text}")
    return response.json()


def apply_remote(remote_url, api_key, blog_name, body, verify):
    """POST a plan to the write endpoint. See docs/API.md
    `POST /api/blogSync/:apiKey/:blog_id/apply` for the full body/response
    shape, and routes/api.js applyBlogSync for the server-side behavior:
    - `maxBlogNumber` and the blog's `status === "closed"` are re-checked
      server-side, never trusted from this script alone (safety net a).
    - a conflict on one item (409-shaped, reported in the response's
      `conflicts`/`errors`) never aborts the rest of that blog's batch.
    - the blog is temporarily reopened and restored around the whole write
      (see model/blogSync/withReopenedBlog.js) - normal,
      expected, nothing your script needs to handle.
    """
    url, shown_url = blog_sync_urls(remote_url, api_key, f"/{quote(blog_name, safe='')}/apply")
    response = requests.post(url, json=body, verify=verify, timeout=120)
    if response.status_code != 200:
        raise RuntimeError(f"POST {shown_url} -> HTTP {response.status_code}: {response.text}")
    return response.json()


def compute_patches(remote_data):
    """*** Adapt this to your own change - copy the shape, swap the fix. ***

    Loops over every article and every markdown<LANG> field named in
    trackedFields (i.e. every configured language, whatever that list is
    on the target instance - never hardcode a language list yourself).
    Returns the `patches` the apply endpoint expects: a list of
    {"id": <remote article id>, "changes": {...}, "old": {...}} entries.
    `changes` carries only the fields you're actually setting; `old` must
    carry the CURRENT value of each of those same fields (from this same
    GET response) so setAndSave can detect if something else changed the
    article in between your read and your write.
    """
    markdown_fields = [f for f in remote_data["trackedFields"] if f.startswith("markdown")]
    patches = []
    for article in remote_data["articles"]:
        changes = {}
        old = {}
        for field in markdown_fields:
            current_text = article.get(field, "")
            new_text, changed = fix_double_paren_links(current_text)
            if changed:
                changes[field] = new_text
                old[field] = current_text
        if changes:
            patches.append({"id": article["id"], "changes": changes, "old": old})
    return patches


def fetch_changelog(remote_url, api_key, article_id, property_name, verify):
    """GET the full changes-log history for one tracked field of one
    article, plus its current live value. See docs/API.md
    `GET /api/blogSync/:apiKey/:articleId/:property/changelog`. `log` is
    unfiltered across every writer, ascending by time; `current` is a
    fresh read of the live value at call time.
    """
    url, shown_url = blog_sync_urls(remote_url, api_key,
                                    f"/{article_id}/{quote(property_name, safe='')}/changelog")
    response = requests.get(url, verify=verify, timeout=30)
    if response.status_code != 200:
        raise RuntimeError(f"GET {shown_url} -> HTTP {response.status_code}: {response.text}")
    return response.json()


def rollback_property(remote_url, api_key, blog_id, max_blog_number, article_id,
                       property_name, attributed_as, steps_back, commit, verify):
    """*** Self-service rollback - undo your own write(s) to one field. ***

    This is the flow the changelog endpoint exists for: a data admin's own
    script made a bad automated change and needs to revert it without
    anyone with direct DB access running rollback.js for them.

    Walks this article's full changelog (fetch_changelog() above) backwards
    from the end, skipping any entry NOT attributed to `attributed_as`
    (your own `apiKeys` name - see the module docstring) until it has
    counted back `steps_back` of YOUR OWN writes to this field, then
    reverts it to that entry's `from` value via the same apply endpoint
    used for every other write. `changelog["current"]` (read fresh, right
    before building the patch) is passed straight through as the patch's
    `old` claim, so if something else touched the field since you read the
    log, `apply`'s own optimistic-concurrency check (setAndSave) reports a
    conflict instead of clobbering it - same protection rollback.js relies
    on, just scoped to your own attribution instead of hardcoded to
    wp-backport.

    `blog_id` and `max_blog_number` are the same values you'd pass to any
    other `apply` call on this blog (see build_apply_body) - a rollback is
    not exempt from the eligibility check (safety net a), and normally
    isn't: you're fixing a write you already made to a closed blog.

    Copy this shape for your own recovery need - e.g. reverting to a
    specific timestamp instead of the Nth-own-write back only changes the
    selection loop below; fetch/build/apply stays the same.
    """
    changelog = fetch_changelog(remote_url, api_key, article_id, property_name, verify)
    own_entries = [e for e in changelog["log"] if e["user"] == attributed_as]
    if steps_back > len(own_entries):
        raise RuntimeError(
            f"only {len(own_entries)} of your own change(s) recorded for "
            f"article {article_id}'s {property_name}, cannot go back {steps_back}"
        )
    target = own_entries[-steps_back]
    body = {
        "maxBlogNumber": max_blog_number,
        "dryRun": not commit,
        "patches": [{
            "id": article_id,
            "changes": {property_name: target["from"]},
            "old": {property_name: changelog["current"]}
        }]
    }
    action = "Reverting" if commit else "Would revert"
    print(f"{action} article {article_id}'s {property_name} to its value "
          f"before the write recorded at {target['timestamp']}...", file=sys.stderr)
    return apply_remote(remote_url, api_key, blog_id, body, verify)


def build_apply_body(max_blog_number, dry_run, patches, creates=None):
    """Mirrors syncBlog.js's buildApplyBody() shape - see docs/API.md for
    the full field list (creates/patches/blogPatch/categories/closeFlags/
    mode). This template only ever patches existing articles; extend
    `creates` (a list of {"localId": ..., "fields": {...}}) yourself if your
    use case also needs to create new ones - remember `fields.predecessorId`
    may reference another entry's own `localId` in the SAME batch (resolved
    server-side once real ids are known, see model/blogSync/blogSyncMerger.js
    remapPredecessorIds) rather than a remote id you'd have to look up.
    """
    return {
        "maxBlogNumber": max_blog_number,
        "dryRun": dry_run,
        "creates": creates or [],
        "patches": patches
    }


def blog_names_in_range(min_blog_number, max_blog_number):
    """WN issues are numbered sequentially (WN001, WN002, ...) but there is
    no "list all blogs" API - this just generates the candidate names for
    the range you asked for. fetch_remote_blog() returns None for any
    number that doesn't exist, quietly skipped below."""
    for n in range(min_blog_number, max_blog_number + 1):
        yield f"WN{n:03d}"


def run(remote_url, api_key, min_blog_number, max_blog_number, commit, verify):
    for blog_name in blog_names_in_range(min_blog_number, max_blog_number):
        remote_data = fetch_remote_blog(remote_url, api_key, blog_name, verify)
        if remote_data is None:
            continue
        patches = compute_patches(remote_data)
        if not patches:
            continue
        body = build_apply_body(max_blog_number, dry_run=not commit, patches=patches)
        action = "Patching" if commit else "Would patch"
        print(f"{blog_name}: {action} {len(patches)} article(s)...", file=sys.stderr)
        result = apply_remote(remote_url, api_key, blog_name, body, verify)
        print(json.dumps({"blog": blog_name, "result": result}, indent=2))
        if result.get("errors"):
            print(f"  {blog_name}: {len(result['errors'])} error(s) reported - review above.", file=sys.stderr)
        if result.get("conflicts"):
            print(f"  {blog_name}: {len(result['conflicts'])} conflict(s) - NOT overwritten, review manually.", file=sys.stderr)


def is_local_remote(remote_url):
    """True if the host of remote_url resolves to loopback / private LAN
    addresses only. Guards --insecure, so TLS verification can't be turned
    off (and the API key sent unverified) against a real remote."""
    host = urlparse(remote_url).hostname
    if not host:
        return False
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        return False
    addresses = {ipaddress.ip_address(info[4][0].split("%")[0]) for info in infos}
    return bool(addresses) and all(a.is_loopback or a.is_private for a in addresses)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--remote-url", required=True, help="Base URL of the target OSMBC instance, e.g. https://osmbc.example.com")
    parser.add_argument("--api-key", help="Your own API key (see module docstring for setup); or set OSMBC_BLOGSYNC_APIKEY")
    parser.add_argument("--min-blog-number", required=True, type=int, help="First WN issue number to check (inclusive)")
    parser.add_argument("--max-blog-number", required=True, type=int, help="Last WN issue number to check (inclusive) - also the safety ceiling sent with every write")
    parser.add_argument("--commit", action="store_true", help="Actually write to the remote (default: dry-run, only prints what each blog would need)")
    parser.add_argument("--insecure", action="store_true", help="Skip TLS certificate verification - ONLY for a local dev server with a self-signed cert, never for a real remote")
    args = parser.parse_args()

    api_key = args.api_key or os.environ.get("OSMBC_BLOGSYNC_APIKEY")
    if not api_key:
        parser.error("no API key: pass --api-key <key> or set the OSMBC_BLOGSYNC_APIKEY environment variable")

    if args.insecure and not is_local_remote(args.remote_url):
        parser.error(f"--insecure is only allowed for a remote resolving to a loopback or private LAN address, not {args.remote_url}")

    verify = not args.insecure
    if args.insecure:
        print("--insecure given: TLS certificate verification is OFF for this run.", file=sys.stderr)
        requests.packages.urllib3.disable_warnings()  # pylint: disable=no-member

    print(f"Remote side: {args.remote_url}, blogs WN{args.min_blog_number:03d}-WN{args.max_blog_number:03d}", file=sys.stderr)
    run(args.remote_url, api_key, args.min_blog_number, args.max_blog_number, args.commit, verify)
    if not args.commit:
        print("Dry-run only (pass --commit to actually write).", file=sys.stderr)


if __name__ == "__main__":
    main()
