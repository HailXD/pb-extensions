/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 kittycatgit */
/* Adapted from https://github.com/kittycatgit/kitty-extensions-0.8/tree/94f794a5399b55c77fa80965395ef0142acd8350/src/MangaHub */

function coverUrl(image) {
  const path = typeof image === "string" ? image.trim() : "";
  if (!path) return `${MH_COVER_PREFIX}no-cover.jpg`;
  const cdnPath = path.replace(/^(?:https?:)?\/\/thumb\.mghcdn\.com\//i, MH_COVER_PREFIX);
  return /^https?:\/\//i.test(cdnPath) ? cdnPath : MH_COVER_PREFIX + cdnPath.replace(/^\/+/, "");
}

function coverFields(manga, details = false) {
  const image = coverUrl(manga.image);
  const fields = { image };
  if (details && manga.image) fields.covers = [image];
  if (typeof Application !== "undefined") {
    fields[details ? "thumbnailUrl" : "imageUrl"] = image;
    fields.contentRating = manga.isPorn || manga.isSoftPorn ? "ADULT" : manga.isSafe ? "SAFE" : "MATURE";
  }
  return fields;
}

function listItem(row) {
  return App.createPartialSourceManga({
    mangaId: row.slug,
    title: row.title?.trim() || row.slug,
    ...coverFields(row),
    ...(typeof row.latestChapter === "number" ? { subtitle: `Chapter ${row.latestChapter}` } : {})
  });
}

function genreId(name) {
  const known = MH_GENRES.find((genre) => genre.label.toLowerCase() === name.toLowerCase());
  return known?.id || name.toLowerCase().replace(/[^a-z0-9._\-@()[\]%?#+=/&:]+/g, "-").replace(/-{2,}/g, "-").replace(/^-|-$/g, "") || "unknown";
}

function mangaTitles(manga, mangaId) {
  const titles = [manga.title?.trim() || mangaId];
  for (const part of (manga.alternativeTitle ?? "").split(";")) {
    const title = part.trim();
    if (title && !titles.includes(title)) titles.push(title);
  }
  return titles;
}

function parseApiManga(manga, mangaId) {
  const tags = (manga.genres ?? "").split(",").map((genre) => genre.trim()).filter(Boolean)
    .map((genre) => App.createTag({ id: genreId(genre), label: genre }));
  const titles = mangaTitles(manga, mangaId);
  const additionalInfo = {};
  if (typeof manga.latestChapter === "number") additionalInfo["Latest Chapter"] = String(manga.latestChapter);
  const chapterCount = manga.chapterCount ?? manga.chapters?.length;
  if (typeof chapterCount === "number") additionalInfo.Chapters = String(chapterCount);
  if (typeof manga.rank === "number") additionalInfo.Rank = `#${manga.rank}`;
  if (manga.isWebtoon) additionalInfo.Format = "Webtoon";
  if (manga.isLicensed) additionalInfo.Licensed = "Yes";
  if (manga.updatedDate) {
    const updated = new Date(manga.updatedDate);
    if (!Number.isNaN(updated.getTime())) additionalInfo.Updated = updated.toISOString().slice(0, 10);
  }
  const status = (manga.status ?? "").toLowerCase();
  const author = manga.author?.trim();
  const artist = manga.artist?.trim();
  return App.createSourceManga({
    id: mangaId,
    mangaInfo: App.createMangaInfo({
      titles,
      ...coverFields(manga, true),
      desc: (manga.description ?? "").trim(),
      status: MH_STATUS_LABELS[status] ?? (status ? status.charAt(0).toUpperCase() + status.slice(1) : "Unknown"),
      hentai: Boolean(manga.isPorn || manga.isSoftPorn || manga.isYaoi),
      ...(author ? { author } : {}),
      ...(artist ? { artist } : {}),
      ...(tags.length ? { tags: [App.createTagSection({ id: "genres", label: "Genres", tags })] } : {}),
      ...(Object.keys(additionalInfo).length ? { additionalInfo } : {})
    })
  });
}

function chapterSourceManga(manga, mangaId) {
  const [primaryTitle, ...secondaryTitles] = mangaTitles(manga, mangaId);
  const { thumbnailUrl, contentRating } = coverFields(manga, true);
  return {
    mangaId,
    mangaInfo: {
      primaryTitle,
      secondaryTitles,
      synopsis: (manga.description ?? "").trim(),
      thumbnailUrl,
      contentRating
    }
  };
}

function parseApiChapters(rows, sourceManga) {
  const sorted = [...rows].sort((a, b) => b.number - a.number);
  return sorted.map((row, index) => {
    const published = row.date ? new Date(row.date) : undefined;
    const title = row.title?.trim();
    return App.createChapter({
      id: String(row.number),
      ...(sourceManga ? { sourceManga } : {}),
      chapNum: row.number,
      langCode: CHAPTER_LANGUAGE,
      sortingIndex: sorted.length - index,
      name: title || `Chapter ${row.number}`,
      ...(published && !Number.isNaN(published.getTime()) ? { time: published } : {})
    });
  });
}

function parseApiPages(payload, keys) {
  const raw = typeof payload === "string" && payload.startsWith(MH_ENCRYPTED_PAGES_PREFIX) ? decryptEncV1(payload, keys) : payload;
  const pages = parseJson(raw);
  const images = Array.isArray(pages?.i) ? pages.i.filter((name) => typeof name === "string" && name.length) : [];
  if (!images.length) throw new Error("MangaHub returned no readable chapter pages");
  const prefix = typeof pages.p === "string" ? pages.p : "";
  return images.map((name) => `${MH_CDN_DOMAIN}/${`${prefix}${name}`.replace(/^\/+/, "")}`);
}

function parseReaderPages(html) {
  if (typeof html !== "string") return [];
  const pages = [];
  for (const [, , src] of html.matchAll(/<img\b[^>]*?\ssrc\s*=\s*(["'])([^"']+)\1/gi)) {
    if (src.startsWith(`${MH_CDN_DOMAIN}/`)) pages.push(src.replace(/&amp;/gi, "&"));
  }
  return pages;
}
