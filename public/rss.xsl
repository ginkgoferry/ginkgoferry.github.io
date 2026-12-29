<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:atom="http://www.w3.org/2005/Atom">
  <xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes"/>
  <xsl:template match="/">
    <html xmlns="http://www.w3.org/1999/xhtml" lang="en">
      <head>
        <title><xsl:value-of select="/rss/channel/title"/> — RSS Feed</title>
        <meta charset="utf-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <meta name="color-scheme" content="light dark"/>
        <style>
          :root {
            --bg: #fdfdfc;
            --surface: #f4f6f4;
            --ink: #141917;
            --ink-soft: #525f5a;
            --ink-faint: #84918c;
            --line: #e7ece9;
            --ginkgo: #b58109;
            --teal: #245c58;
          }
          @media (prefers-color-scheme: dark) {
            :root {
              --bg: #0c0f0e;
              --surface: #141917;
              --ink: #ecefe9;
              --ink-soft: #96a49f;
              --ink-faint: #7f8f89;
              --line: #1f2724;
              --ginkgo: #e6b84c;
              --teal: #74bdb7;
            }
          }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            background: var(--bg);
            color: var(--ink);
            font-family: 'IBM Plex Sans', 'PingFang SC', -apple-system, BlinkMacSystemFont, sans-serif;
            line-height: 1.75;
            -webkit-font-smoothing: antialiased;
          }
          main {
            max-width: 43.5rem;
            margin: 0 auto;
            padding: 3.5rem 1.5rem 5rem;
          }
          .banner {
            padding: 1rem 1.25rem;
            margin-bottom: 2.5rem;
            background: var(--surface);
            border: 1px solid var(--line);
            border-left: 3px solid var(--ginkgo);
            border-radius: 10px;
            font-size: 0.9rem;
            color: var(--ink-soft);
          }
          .banner code {
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 0.84em;
            color: var(--ink);
          }
          h1 {
            margin: 0;
            font-family: Georgia, serif;
            font-size: 2.3rem;
            font-weight: 500;
            letter-spacing: -0.02em;
          }
          .desc {
            margin: 0.65rem 0 0;
            color: var(--ink-soft);
          }
          .home-link {
            display: inline-block;
            margin-top: 1rem;
            color: var(--teal);
            text-decoration: none;
            font-size: 0.9rem;
          }
          .home-link:hover { text-decoration: underline; }
          h2 {
            margin: 2.75rem 0 0.9rem;
            font-size: 0.92rem;
            font-weight: 600;
            color: var(--ink-faint);
          }
          .items {
            list-style: none;
            margin: 0;
            padding: 0;
            border-top: 1px solid var(--line);
          }
          .items li {
            padding: 1.15rem 0;
            border-bottom: 1px solid var(--line);
          }
          .item-title {
            font-size: 1.05rem;
            font-weight: 600;
            color: var(--ink);
            text-decoration: none;
          }
          .item-title:hover { color: var(--ginkgo); }
          .item-date {
            display: block;
            margin-top: 0.2rem;
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 0.78rem;
            color: var(--ink-faint);
          }
          .item-desc {
            margin: 0.45rem 0 0;
            font-size: 0.9rem;
            color: var(--ink-soft);
          }
        </style>
      </head>
      <body>
        <main>
          <div class="banner">
            <strong>This is an RSS feed.</strong> Copy the URL <code><xsl:value-of select="/rss/channel/atom:link/@href"/></code> into your feed reader (NetNewsWire, Reeder, Feedly, Inoreader, etc.) to subscribe.
          </div>
          <header>
            <h1><xsl:value-of select="/rss/channel/title"/></h1>
            <p class="desc"><xsl:value-of select="/rss/channel/description"/></p>
            <a class="home-link">
              <xsl:attribute name="href"><xsl:value-of select="/rss/channel/link"/></xsl:attribute>
              ← Visit website
            </a>
          </header>
          <h2>Recent entries</h2>
          <ul class="items">
            <xsl:for-each select="/rss/channel/item">
              <li>
                <a class="item-title">
                  <xsl:attribute name="href"><xsl:value-of select="link"/></xsl:attribute>
                  <xsl:value-of select="title"/>
                </a>
                <span class="item-date"><xsl:value-of select="pubDate"/></span>
                <p class="item-desc"><xsl:value-of select="description"/></p>
              </li>
            </xsl:for-each>
          </ul>
        </main>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
