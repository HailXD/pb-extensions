const { Mangahub, MangahubInfo } = ROOT.Sources;
const hasNativeAPI = typeof Application !== "undefined" &&
  ["getState", "setState", "scheduleRequest", "registerInterceptor", "Selector", "crypto_md5Hash",
    "arrayBufferToUTF8String", "getDefaultUserAgent"].every((method) => typeof Application[method] === "function");
const Mangahub9Info = {
  ...MangahubInfo,
  name: ENTRY.name,
  version: ENTRY.version,
  author: ENTRY.author,
  description: ENTRY.desc
};

let ready;
async function nativeSource() {
  ready ??= (async () => {
    const extension = loadNative();
    await extension.initialise();
    return extension;
  })().catch((error) => {
    ready = undefined;
    throw error;
  });
  return ready;
}

function partial(item) {
  return App.createPartialSourceManga({
    mangaId: item.mangaId, title: item.title, image: item.imageUrl, imageUrl: item.imageUrl,
    subtitle: item.subtitle ?? item.supertitle, contentRating: item.contentRating
  });
}

function page({ items, metadata }) {
  return App.createPagedResults({ results: items.map(partial), metadata: metadata?.completed ? undefined : metadata });
}

class Mangahub9 extends Mangahub {
  async getMangaDetails(mangaId) {
    const extension = await nativeSource();
    const { mangaInfo } = await extension.getMangaDetails(mangaId);
    const tags = mangaInfo.tagGroups?.map((group) => App.createTagSection({
      id: group.id, label: group.title,
      tags: group.tags.map((tag) => App.createTag({ id: tag.id, label: tag.title }))
    }));
    return App.createSourceManga({
      id: mangaId,
      mangaInfo: App.createMangaInfo({
        ...mangaInfo,
        titles: [mangaInfo.primaryTitle, ...mangaInfo.secondaryTitles],
        image: mangaInfo.thumbnailUrl,
        desc: mangaInfo.synopsis,
        hentai: mangaInfo.contentRating === "ADULT",
        tags
      })
    });
  }

  async getChapters(mangaId) {
    const extension = await nativeSource();
    const manga = await extension.getMangaDetails(mangaId);
    return (await extension.getChapters(manga)).map((chapter) => App.createChapter({
      id: chapter.chapterId, sourceManga: chapter.sourceManga,
      chapNum: chapter.chapNum, name: chapter.title || `Chapter ${chapter.chapNum}`,
      langCode: "\u{1F1EC}\u{1F1E7}", time: chapter.publishDate, sortingIndex: chapter.sortingIndex
    }));
  }

  async getChapterDetails(mangaId, chapterId) {
    const extension = await nativeSource();
    return App.createChapterDetails(await extension.getChapterDetails({ sourceManga: { mangaId }, chapterId }));
  }

  async getSearchResults(query, metadata) {
    const extension = await nativeSource();
    const { sort, ...filters } = this.searchFilters(query?.includedTags);
    return page(await extension.getSearchResults({ title: query?.title, metadata: filters }, metadata, { id: sort }));
  }

  async getHomePageSections(callback) {
    const extension = await nativeSource();
    const sections = (await extension.getDiscoverSections()).filter(({ id }) => id !== "genres");
    await Promise.all(sections.map(async (section) => {
      const featured = section.id === "popular-updates";
      const header = {
        id: section.id, title: section.title, type: featured ? "featured" : "singleRowNormal",
        containsMoreItems: !featured
      };
      callback(App.createHomeSection(header));
      const { items } = await extension.getDiscoverSectionItems(section);
      callback(App.createHomeSection({ ...header, items: items.map(partial) }));
    }));
  }

  async getViewMoreItems(id, metadata) {
    const extension = await nativeSource();
    return page(await extension.getDiscoverSectionItems({ id }, metadata));
  }
}

_Sources = { Mangahub9: hasNativeAPI ? Mangahub9 : Mangahub, Mangahub9Info };
ROOT.Sources = _Sources;
if (typeof exports === "object" && typeof module !== "undefined") module.exports.Sources = _Sources;
