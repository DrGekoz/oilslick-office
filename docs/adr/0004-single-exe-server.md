# 0004 — One exe serves the window and the HTTP API on 8791 / tailnet 9444

Status: accepted (2027-01-01)

The Rust exe is both the desktop window and the HTTP server on 127.0.0.1:8791
(what the tailnet :9444 mapping points at). The v1 route contract is kept
unchanged: `GET /`, `GET /api/office`, `GET /api/office/health`,
`POST /api/agent/kill`, `POST /api/agent/kill_all`,
`POST /api/office/terminal/{open,input,resize,status,stream,close}`.

The office bundle also carries a copy of the customised pixel-office plugin it
needs to run (the only plugin the Office requires). The host boundary accepts
only loopback and `*.ts.net` authorities and same-origin mutations.

Alternative considered: a desktop-only window with the tailnet page dropped or
behind a `--serve` flag. Rejected: the phone page and the fixed tailnet URL
must keep working.
