# Security policy

## Reporting a vulnerability

Report it privately, by either route:

- GitHub Private Vulnerability Reporting:
  <https://github.com/aravhawk/arav-portfolio/security/advisories/new>
- Email: <security@aravjain.dev>

**Never report a security vulnerability in a public GitHub issue or a public
pull request.**

Include what you found, where (a URL, route or file), the steps to reproduce
it, and what an attacker could do with it.

## Scope

- The code on the latest `main` of this repository. Older commits are not
  patched.
- The site it builds, <https://arav.pro>, including the newsletter signup at
  `POST /api/subscribe`.

`blog-editor/` is a local writing tool with no authentication. It is meant to
run on your own machine and is not part of the deployed site.

## Testing the live site

Do not flood the newsletter signup, run load tests, or try to read or change
data that is not yours. Run the project locally to test instead (see the
[README](README.md)).
