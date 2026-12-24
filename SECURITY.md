# Security policy

## Supported versions

The latest minor release gets security fixes. While the version is below 1.0, that is the latest
`0.x`.

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's
[private vulnerability reporting](https://github.com/khojiakbarr/data-table/security/advisories/new)
and say what an attacker could do, how to reproduce it, and which version you saw it in. If that page is not open to you, open an issue that
says only that you have a report to make, and nothing about what it is.

The table renders values through React and never sets HTML from your data, so a cell's value cannot
inject markup. What your own `cell`, `header` and `renderDetail` return is yours to make safe.

`onQueryChange` hands your server field names, operators and values as the browser holds them, and a
browser can be made to send anything. Check every field against a list of your own before it reaches
SQL, and pass every value as a parameter.
