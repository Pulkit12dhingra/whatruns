# Security Policy

whatruns is a security tool. Bugs that make it miss something are security bugs.

## Reporting a vulnerability

Please **do not open a public issue** for:

- a bypass that hides a dangerous execution point from whatruns, for example a
  config shape the tool accepts but whatruns does not parse
- any way to make whatruns itself execute code, read files outside the scanned
  directory, or hang while scanning a crafted repository

Report it privately through
[GitHub private vulnerability reporting](https://github.com/gopal-gautam/whatruns/security/advisories/new).
Include a minimal repository (or file tree) that reproduces the problem.

We aim to acknowledge reports within 3 working days and to ship a fix or
mitigation within 30 days. With your permission, we will credit you in the
release notes.

## Not a vulnerability

Open these as ordinary issues:

- a new tool or config format we don't support yet: use the "New surface" issue
  template
- a false positive
- a missing detection rule, when nothing in whatruns is broken

## Supported versions

Only the latest release receives security fixes.
