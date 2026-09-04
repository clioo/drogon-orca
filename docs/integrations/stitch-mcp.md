# Stitch MCP

Drogon uses the remote Google Stitch MCP server only for constrained visual exploration against the existing Orca interface.

## Codex configuration

The server is configured at the user level, not in this repository:

```toml
[mcp_servers.stitch]
url = "https://stitch.googleapis.com/mcp"

[mcp_servers.stitch.http_headers]
"X-Goog-Api-Key" = "<STITCH_API_KEY>"
```

Keep the real key out of source control, screenshots, prompts, and issue descriptions. Verify the connection with `codex mcp get stitch`; Codex masks the header value in its output.

## Design workflow

1. Start from a screenshot or exact structural inventory of the current Orca surface.
2. Preserve Orca's window layout, tab/pane mechanics, density, tokens, and existing components.
3. Explore only the new surfaces required by the product specification: Recipe, Bots, Meetings, Quick Session, and Mentu evidence/metrics.
4. Compare every proposal with `docs/STYLEGUIDE.md` and `src/renderer/src/assets/main.css` before accepting it.
5. Treat generated imagery as disposable reference, never as authority over the codebase or the Mentu recipe JSON.

The initial standalone dark-workbench concept was rejected because it diverged too far from Orca. Drogon must feel like Orca evolved, not a redesigned application shell.
