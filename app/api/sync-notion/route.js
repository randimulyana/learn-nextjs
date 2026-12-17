import { CACHE_TAG_POSTS } from "@/lib/post";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

const NOTION_VERSION = "2022-06-28";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const secret = searchParams.get("secret");

  if (process.env.SYNC_SECRET && secret !== process.env.SYNC_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const notionToken = process.env.NOTION_TOKEN;
  const databaseId = process.env.NOTION_DATABASE_ID;
  const strapiToken = process.env.STRAPI_API_TOKEN;
  const cmsUrl = process.env.CMS_URL || "http://localhost:1337";

  if (!notionToken || !databaseId || !strapiToken) {
    return NextResponse.json(
      { error: "Missing NOTION_TOKEN, NOTION_DATABASE_ID, or STRAPI_API_TOKEN" },
      { status: 500 }
    );
  }

  try {
    const queryRes = await fetch(
      `https://api.notion.com/v1/databases/${databaseId}/query`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${notionToken}`,
          "Notion-Version": NOTION_VERSION,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filter: {
            property: "Status",
            select: { equals: "Ready" },
          },
        }),
        cache: "no-store",
      }
    );

    if (!queryRes.ok) {
      const err = await queryRes.text();
      return NextResponse.json({ error: "Notion query failed", details: err }, { status: 500 });
    }

    const { results = [] } = await queryRes.json();
    const synced = [];

    for (const page of results) {
      const props = page.properties || {};
      const title =
        getPlainText(props.Title?.title) ||
        getPlainText(props.Name?.title) ||
        "Untitled";
      const slug =
        getPlainText(props.Slug?.rich_text) ||
        title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
      const description = getPlainText(props.Description?.rich_text) || "";
      const author = getPlainText(props.Author?.rich_text) || "Randi";

      const body = await fetchBlocksAsMarkdown(page.id, notionToken);

      const strapiRes = await fetch(`${cmsUrl}/api/posts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${strapiToken}`,
        },
        body: JSON.stringify({
          data: { title, slug, description, author, body },
        }),
      });

      if (!strapiRes.ok) {
        const err = await strapiRes.text();
        throw new Error(`Strapi POST failed for "${title}": ${err}`);
      }

      await fetch(`https://api.notion.com/v1/pages/${page.id}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${notionToken}`,
          "Notion-Version": NOTION_VERSION,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          properties: {
            Status: { select: { name: "Published" } },
          },
        }),
      });

      synced.push({ title, slug });
    }

    if (synced.length > 0) {
      revalidateTag(CACHE_TAG_POSTS);
    }

    return NextResponse.json({
      syncedCount: synced.length,
      synced,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || "Sync failed" },
      { status: 500 }
    );
  }
}

function getPlainText(richTextArray) {
  if (!Array.isArray(richTextArray)) return "";
  return richTextArray.map((t) => t.plain_text || "").join("").trim();
}

async function fetchBlocksAsMarkdown(pageId, notionToken) {
  const res = await fetch(
    `https://api.notion.com/v1/blocks/${pageId}/children?page_size=100`,
    {
      headers: {
        Authorization: `Bearer ${notionToken}`,
        "Notion-Version": NOTION_VERSION,
      },
      cache: "no-store",
    }
  );
  if (!res.ok) return "";
  const { results = [] } = await res.json();

  return results
    .map((block) => {
      const type = block.type;
      const content = block[type];
      if (!content) return "";
      const text = getPlainText(content.rich_text);
      switch (type) {
        case "heading_1":
          return `# ${text}`;
        case "heading_2":
          return `## ${text}`;
        case "heading_3":
          return `### ${text}`;
        case "bulleted_list_item":
          return `- ${text}`;
        case "numbered_list_item":
          return `1. ${text}`;
        case "quote":
          return `> ${text}`;
        case "code":
          return `\`\`\`${content.language || ""}\n${text}\n\`\`\``;
        case "paragraph":
        default:
          return text;
      }
    })
    .filter(Boolean)
    .join("\n\n");
}
