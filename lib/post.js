import { marked } from "marked";
import qs from "qs";

export const CACHE_TAG_POSTS = "posts";

const BACKEND_URL = process.env.CMS_URL || "http://localhost:1337";

export async function getPost(slug) {
  const { data } = await fetchPosts({
    filters: {
      slug: {
        $eq: slug,
      },
    },
    fields: ["slug", "title", "description", "publishedAt", "author", "body"],
    populate: { image: { fields: ["url"] } },
    pagination: { pageSize: 1, withCount: false },
  });
  if (data.length === 0) {
    return null;
  }
  const item = data[0];
  const attrs = item.attributes ?? item;
  return {
    ...toPost(item),
    body: marked(attrs.body ?? "", { headerIds: false, mangle: false }),
  };
}

export async function getAllPosts(pageSize, page) {
  const { data, meta } = await fetchPosts({
    fields: ["slug", "title", "description", "publishedAt", "author", "body"],
    populate: { image: { fields: ["url"] } },
    sort: ["updatedAt:desc"],
    pagination: { pageSize, page },
  });
  return {
    pageCount: meta.pagination.pageCount,
    posts: data.map(toPost),
  };
}

export async function getSlugs() {
  const { data } = await fetchPosts({
    fields: ["slug"],
    sort: ["publishedAt:desc"],
    pagination: { pageSize: 100 },
  });
  return data.map((item) => (item.attributes ?? item).slug);
}

async function fetchPosts(parameters) {
  const url =
    `${BACKEND_URL}/api/posts?` +
    qs.stringify(parameters, { encodeValuesOnly: true });
  console.log(url);
  const response = await fetch(url, {
    next: {
      tags: [CACHE_TAG_POSTS],
    },
  });
  if (!response.ok) {
    throw new Error(response.statusText);
  }
  return await response.json();
}

function toPost(item) {
  const attrs = item.attributes ?? item;
  const imageUrl =
    attrs.image?.data?.attributes?.url ?? attrs.image?.url ?? "";
  return {
    slug: attrs.slug,
    title: attrs.title,
    description: attrs.description,
    author: attrs.author,
    date: attrs.publishedAt ? attrs.publishedAt.slice(0, "yyyy-mm-dd".length) : "",
    image: imageUrl ? BACKEND_URL + imageUrl : "",
  };
}
