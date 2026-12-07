exportModule({
	id: "browseFilters",
	description: "$browseFilters_description",
	isDefault: true,
	categories: ["Browse"],
	urlMatch: function(url){
		return /^https:\/\/anilist\.co\/search\/(anime|manga)/.test(url);
	},
	code: function(){
		const customSorts = {
			TITLE_ROMAJI: "Title ↑",
			TITLE_ROMAJI_DESC: "Title ↓",
			POPULARITY_DESC: "Popularity ↓",
			POPULARITY: "Popularity ↑",
			SCORE_DESC: "Average Score ↓",
			SCORE: "Average Score ↑",
			TRENDING_DESC: "Trending",
			FAVOURITES_DESC: "Favorites",
			ID_DESC: "Date Added",
			START_DATE_DESC: "Release Date ↓",
			START_DATE: "Release Date ↑"
		};
		const customAnime = {EPISODES_DESC: "Episodes ↓", EPISODES: "Episodes ↑", DURATION_DESC: "Duration ↓", DURATION: "Duration ↑"};
		const customManga = {CHAPTERS_DESC: "Chapters ↓", CHAPTERS: "Chapters ↑", VOLUMES_DESC: "Volumes ↓", VOLUMES: "Volumes ↑"};
		function addSorts(){
			const typeMatch = location.pathname.match(/^\/search\/(anime|manga)/);
			const sorts = document.querySelector(".sort-wrap.sort-select");
			if(!typeMatch){
				return;
			}
			if(!sorts || !sorts.__vue__ || !sorts.__vue__.sortOptions){
				setTimeout(addSorts,200);
				return;
			}
			const type = typeMatch[1];
			Object.keys(sorts.__vue__.sortOptions).forEach(key => delete sorts.__vue__.sortOptions[key])
			Object.assign(sorts.__vue__.sortOptions, customSorts, type === "anime" ? customAnime : customManga)
		}
		setTimeout(addSorts,200);
	}
})
