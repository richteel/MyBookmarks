import { describe, expect, it } from "vitest";
import { htmlToMarkdown, markdownToHtml, noteToPlainText } from "./markdown";

describe("notes markdown", () => {
  it("turns hidden text into a hidden span and back", () => {
    const html = markdownToHtml("User: rich\nPassword: ||hunter2||");
    expect(html).toContain('<span data-hidden="">hunter2</span>');
    expect(htmlToMarkdown(html)).toBe("User: rich  \nPassword: ||hunter2||");
  });

  it("converts the old app's hidden spans", () => {
    expect(htmlToMarkdown('Login <b>admin</b> / <span style="display:none">s3cret</span>')).toBe("Login **admin** / ||s3cret||");
  });

  it("converts tables and links", () => {
    const md = htmlToMarkdown('<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td><a href="https://x.test">x</a></td></tr></table>');
    expect(md).toContain("| A | B |");
    expect(md).toContain("[x](https://x.test)");
  });

  it("strips scripts and opens links in a new tab", () => {
    const html = markdownToHtml('[a](https://a.test) <script>alert(1)</script><img src=x onerror="alert(1)">');
    expect(html).not.toContain("script");
    expect(html).not.toContain("onerror");
    expect(html).toContain('target="_blank"');
  });

  it("leaves hidden text out of plain text", () => {
    expect(noteToPlainText("pw ||secret|| **bold**")).toBe("pw bold");
  });
});
