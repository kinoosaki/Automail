void (function(){
	const miniProfilePopup = vvShared.createHoverPopup("hohMiniProfilePopup");
	const miniMediaPopup = vvShared.createHoverPopup("hohMiniMediaPopup");
	const imagePreviewPopup = vvShared.createHoverPopup("hohImagePreviewPopup");

	let activeUserQuery = "";
	let activeMediaQuery = "";
	let activeImageHref = "";

	const renderMiniProfile = function(user){
		const wrap = create("div","hohMiniProfileWrap");
		if(user.bannerImage){
			wrap.style.backgroundImage = 'url("' + user.bannerImage.replace(/"/g,"%22") + '")'
		}
		const accentRgb = vvShared.color.normalizeProfileColor(user.options && user.options.profileColor);
		wrap.style.setProperty("--hoh-mini-accent",accentRgb);

		const header = create("div","hohMiniProfileHeader",false,wrap);
		const userPath = "/user/" + encodeURIComponent(user.name);
		const avatar = create("a","hohMiniProfileAvatar",false,header);
		avatar.href = userPath;
		if(user.avatar && user.avatar.large){
			avatar.style.backgroundImage = 'url("' + user.avatar.large.replace(/"/g,"%22") + '")'
		}

		const nameLink = create("a","hohMiniProfileName",user.name,header);
		nameLink.href = userPath;

		if(user.isFollower || user.isFollowing){
			let badgeText = translate("$vv_badgeFollowing");
			if(user.isFollower && user.isFollowing){
				badgeText = translate("$relations_mutuals")
			}
			else if(user.isFollower){
				badgeText = translate("$relations_follows_you_badge")
			}
			const followBadge = create("span","hohMiniProfileBadge",badgeText,header);
			followBadge.style.backgroundColor = "rgba(" + accentRgb + ", .85)"
		}

		if(user.donatorTier > 0){
			const donatorText = user.donatorTier > 3 && user.donatorBadge ? user.donatorBadge : "Donator";
			create("span","hohMiniProfileDonator",donatorText,header)
		}

		const body = create("div","hohMiniProfileBody",false,wrap);
		if(useScripts.vvMiniProfileShowBio && user.about){
			const aboutEl = create("div","hohMiniProfileAbout",false,body);
			aboutEl.innerHTML = DOMPurify.sanitize(user.about)
		}

		const favCount = Math.min(25,Math.max(1,parseInt(useScripts.vvMiniProfileFavourites,10) || 6));

		const addFavRow = function(label,items,basePath){
			if(!items || !items.length){
				return
			}
			create("div","hohMiniProfileSectionTitle",label,body);
			const row = create("div","hohMiniProfileFavRow",false,body);
			items.slice(0,favCount).forEach(item => {
				const link = create("a","hohMiniProfileFavItem",false,row);
				link.href = "/" + basePath + "/" + item.id;
				link.title = (item.title && item.title.userPreferred) || (item.name && item.name.userPreferred) || "";
				const imgUrl = (item.coverImage && item.coverImage.medium) || (item.image && item.image.medium) || "";
				if(imgUrl){
					link.style.backgroundImage = 'url("' + imgUrl.replace(/"/g,"%22") + '")'
				}
			})
		};

		if(user.favourites){
			if(useScripts.vvMiniProfileShowAnime){
				addFavRow(translate("$generic_anime"),user.favourites.anime && user.favourites.anime.nodes,"anime")
			}
			if(useScripts.vvMiniProfileShowManga){
				addFavRow(translate("$generic_manga"),user.favourites.manga && user.favourites.manga.nodes,"manga")
			}
			if(useScripts.vvMiniProfileShowCharacters){
				addFavRow(translate("$vv_characters"),user.favourites.characters && user.favourites.characters.nodes,"character")
			}
			if(useScripts.vvMiniProfileShowStaff){
				addFavRow(translate("$vv_staff"),user.favourites.staff && user.favourites.staff.nodes,"staff")
			}
		}

		return wrap
	};

	const onHoverUserAnchor = async function(anchor){
		if(!useScripts.vvMiniProfile){
			return
		}
		const href = anchor.getAttribute("href") || "";
		let username = "";
		const m = href.match(/^\/user\/([^/?#]+)/);
		if(m){
			username = decodeURIComponent(m[1])
		}
		else{
			username = anchor.textContent.trim().replace(/^@/,"")
		}
		if(!username){
			return
		}
		activeUserQuery = username.toLowerCase();
		miniProfilePopup.setContent(create("div","hohMiniLoading",translate("$loading")));
		miniProfilePopup.show();
		miniProfilePopup.positionAtAnchor(anchor);

		const includeAuth = Boolean(useScripts.accessToken);
		const authFields = includeAuth ? "isFollower isFollowing" : "";
		const favCount = Math.min(25,Math.max(1,parseInt(useScripts.vvMiniProfileFavourites,10) || 6));
		const query = `query($name: String){
			User(name: $name){
				id
				name
				about(asHtml: true)
				avatar{ large }
				bannerImage
				donatorTier
				donatorBadge
				${authFields}
				options{ profileColor }
				favourites{
					anime(page: 1, perPage: ${favCount}){ nodes{ id title{ userPreferred } coverImage{ medium } } }
					manga(page: 1, perPage: ${favCount}){ nodes{ id title{ userPreferred } coverImage{ medium } } }
					characters(page: 1, perPage: ${favCount}){ nodes{ id name{ userPreferred } image{ medium } } }
					staff(page: 1, perPage: ${favCount}){ nodes{ id name{ userPreferred } image{ medium } } }
				}
			}
		}`;
		const res = await anilistAPI(query, {
			variables: {name: username},
			cacheKey: "hohMiniProfile2_" + username.toLowerCase() + "_" + favCount,
			duration: 15 * 60 * 1000,
			auth: true
		});
		if(activeUserQuery !== username.toLowerCase()){
			return
		}
		if(!anchor.isConnected){
			miniProfilePopup.hideNow();
			return
		}
		if(!res || res.errors || !res.data || !res.data.User){
			miniProfilePopup.hideNow();
			return
		}
		miniProfilePopup.setContent(renderMiniProfile(res.data.User));
		miniProfilePopup.positionAtAnchor(anchor)
	};

	const addThumbRow = function(container,label,items,getHref){
		if(!items || !items.length){
			return
		}
		create("div","hohMiniMediaSectionTitle",label,container);
		const row = create("div","hohMiniMediaCardRow",false,container);
		items.slice(0,6).forEach(item => {
			const node = item.node || item;
			if(!node || !node.id){
				return
			}
			const link = create("a","hohMiniMediaCard",false,row);
			const href = getHref(node);
			if(href){
				link.href = href
			}
			const imgUrl = (node.coverImage && node.coverImage.medium) || (node.image && (node.image.medium || node.image.large)) || "";
			if(imgUrl){
				link.style.backgroundImage = 'url("' + imgUrl.replace(/"/g,"%22") + '")'
			}
			link.title = (node.title && node.title.userPreferred) || (node.name && node.name.userPreferred) || ""
		})
	};

	const renderMiniMedia = function(media){
		const wrap = create("div","hohMiniMediaWrap");
		if(media.bannerImage && !useScripts.vvMiniMediaHideBanner){
			const banner = create("div","hohMiniMediaBanner",false,wrap);
			banner.style.backgroundImage = 'url("' + media.bannerImage.replace(/"/g,"%22") + '")'
		}
		const content = create("div","hohMiniMediaContent",false,wrap);
		const left = create("div","hohMiniMediaLeft",false,content);
		const mediaPath = "/" + String(media.type || "anime").toLowerCase() + "/" + media.id;
		if(!useScripts.vvMiniMediaHideCover){
			const poster = create("a","hohMiniMediaPoster",false,left);
			poster.href = mediaPath;
			if(media.coverImage && media.coverImage.large){
				poster.style.backgroundImage = 'url("' + media.coverImage.large.replace(/"/g,"%22") + '")'
			}
		}

		const metaRows = [];
		if(media.format){
			metaRows.push([translate("$dataSet_format"),distributionFormats[media.format] || media.format])
		}
		if(media.episodes){
			metaRows.push([translate("$dataSet_episodes"),String(media.episodes)])
		}
		if(media.chapters){
			metaRows.push([translate("$dataSet_chapters"),String(media.chapters)])
		}
		if(media.averageScore){
			metaRows.push([translate("$dataSet_averageScore"),media.averageScore + "%"])
		}
		if(media.status){
			metaRows.push([translate("$dataSet_status"),media.status.replace(/_/g," ")])
		}
		if(media.startDate && media.startDate.year){
			metaRows.push([translate("$dataSet_releaseDate"),media.season ? (media.season + " " + media.startDate.year) : String(media.startDate.year)])
		}
		if(media.studios && media.studios.edges){
			const mainStudios = media.studios.edges.filter(e => e && e.isMain && e.node).map(e => e.node.name);
			if(mainStudios.length){
				metaRows.push([translate("$dataSet_studios"),mainStudios.join(", ")])
			}
		}

		const metaBox = create("div","hohMiniMediaMeta",false,left);
		metaRows.forEach(pair => {
			const row = create("div","hohMiniMediaMetaItem",false,metaBox);
			create("div","hohMiniMediaMetaLabel",pair[0],row);
			create("div","hohMiniMediaMetaVal",pair[1],row)
		});

		const right = create("div","hohMiniMediaRight",false,content);
		const titleLink = create("a","hohMiniMediaTitle",(media.title && media.title.userPreferred) || "",right);
		titleLink.href = mediaPath;

		if(media.genres && media.genres.length){
			const genresRow = create("div","hohMiniMediaGenres",false,right);
			media.genres.slice(0,5).forEach(g => {
				create("span","hohMiniMediaChip",g,genresRow)
			})
		}

		if(media.description){
			const desc = create("div","hohMiniMediaDesc",false,right);
			desc.innerHTML = DOMPurify.sanitize(media.description)
		}

		if(!useScripts.vvMiniMediaHideTags && media.tags && media.tags.length){
			const visibleTags = media.tags.filter(t => t && !t.isMediaSpoiler && !t.isGeneralSpoiler).slice(0,6);
			if(visibleTags.length){
				const tagsRow = create("div","hohMiniMediaTags",false,right);
				visibleTags.forEach(t => {
					create("span","hohMiniMediaTag",t.name + " (" + t.rank + "%)",tagsRow)
				})
			}
		}

		if(!useScripts.vvMiniMediaHideRelations && media.relations && media.relations.edges){
			addThumbRow(right,translate("$submenu_relations"),media.relations.edges,node => "/" + String(node.type || "ANIME").toLowerCase() + "/" + node.id)
		}
		if(!useScripts.vvMiniMediaHideCharacters && media.characters && media.characters.nodes){
			addThumbRow(right,translate("$vv_characters"),media.characters.nodes,node => "/character/" + node.id)
		}
		if(!useScripts.vvMiniMediaHideStaff && media.staff && media.staff.nodes){
			addThumbRow(right,translate("$vv_staff"),media.staff.nodes,node => "/staff/" + node.id)
		}

		return wrap
	};

	const onHoverMediaAnchor = async function(anchor){
		if(!useScripts.vvMiniMedia){
			return
		}
		const href = anchor.getAttribute("href") || "";
		const m = href.match(/\/(anime|manga)\/(\d+)/i);
		if(!m){
			return
		}
		const mediaType = m[1].toUpperCase();
		const mediaId = parseInt(m[2],10);
		const reqKey = mediaType + ":" + mediaId;
		activeMediaQuery = reqKey;

		miniMediaPopup.setContent(create("div","hohMiniLoading",translate("$loading")));
		miniMediaPopup.show();
		miniMediaPopup.positionAtAnchor(anchor);

		const query = `query($id: Int, $type: MediaType){
			Media(id: $id, type: $type){
				id
				type
				title{ userPreferred }
				description(asHtml: true)
				coverImage{ large }
				bannerImage
				format
				episodes
				chapters
				averageScore
				status
				season
				startDate{ year }
				genres
				studios{ edges{ isMain node{ id name } } }
				tags{ name rank isMediaSpoiler isGeneralSpoiler }
				relations{ edges{ relationType node{ id type title{ userPreferred } coverImage{ medium } } } }
				characters(page: 1, perPage: 6){ nodes{ id name{ userPreferred } image{ medium } } }
				staff(page: 1, perPage: 6){ nodes{ id name{ userPreferred } image{ medium } } }
			}
		}`;
		const res = await anilistAPI(query, {
			variables: {id: mediaId, type: mediaType},
			cacheKey: "hohMiniMedia2_" + mediaType + "_" + mediaId,
			duration: 30 * 60 * 1000,
			auth: true
		});
		if(activeMediaQuery !== reqKey){
			return
		}
		if(!anchor.isConnected){
			miniMediaPopup.hideNow();
			return
		}
		if(!res || res.errors || !res.data || !res.data.Media){
			miniMediaPopup.hideNow();
			return
		}
		miniMediaPopup.setContent(renderMiniMedia(res.data.Media));
		miniMediaPopup.positionAtAnchor(anchor)
	};

	const onHoverImageLink = function(anchor){
		if(!useScripts.vvImageLinkPreview){
			return
		}
		const href = anchor.getAttribute("href");
		if(!href || !/^https?:\/\//i.test(href)){
			return
		}
		activeImageHref = href;
		const img = document.createElement("img");
		img.className = "hohImagePreviewImg";
		img.onload = function(){
			if(activeImageHref !== href || !anchor.isConnected || !anchor.matches(":hover")){
				return
			}
			imagePreviewPopup.setContent(img);
			imagePreviewPopup.show();
			imagePreviewPopup.positionAtAnchor(anchor)
		};
		img.src = href
	};

	const bindHoverTargets = function(){
		if(useScripts.vvMiniProfile){
			const miniProfileSelectors = [".activity-entry a.name"];
			if(useScripts.vvMiniProfileHoverTags){
				miniProfileSelectors.push('.markdown a[href^="/user/"]')
			}
			document.querySelectorAll(miniProfileSelectors.map(s => s + ":not([data-hoh-mini-user])").join(", ")).forEach(el => {
				el.dataset.hohMiniUser = "true";
				miniProfilePopup.bindAnchor(el,onHoverUserAnchor,300)
			})
		}
		if(useScripts.vvMiniMedia){
			const miniMediaSelectors = [];
			if(useScripts.vvMiniMediaHoverActivityTitles){
				miniMediaSelectors.push(".activity-entry a.title")
			}
			if(useScripts.vvMiniMediaHoverEmbeds){
				miniMediaSelectors.push("a.media-embed")
			}
			if(useScripts.vvMiniMediaHoverRelations){
				miniMediaSelectors.push(".relations .media-preview-card a.cover");
				miniMediaSelectors.push(".relations .media-preview-card a.title")
			}
			if(miniMediaSelectors.length){
				document.querySelectorAll(miniMediaSelectors.map(s => s + ":not([data-hoh-mini-media])").join(", ")).forEach(el => {
					el.dataset.hohMiniMedia = "true";
					miniMediaPopup.bindAnchor(el,onHoverMediaAnchor,300)
				})
			}
		}
		if(useScripts.vvImageLinkPreview){
			document.querySelectorAll('.markdown a[href]:not([data-hoh-img-preview])').forEach(el => {
				if(el.querySelector("img")){
					return
				}
				const href = el.getAttribute("href") || "";
				if(/^https?:\/\//i.test(href) && /\.(png|jpe?g|gif|webp)(\?.*)?$/i.test(href)){
					el.dataset.hohImgPreview = "true";
					imagePreviewPopup.bindAnchor(el,onHoverImageLink,200)
				}
			})
		}
	};

	exportModule({
		id: "vvMiniProfile",
		description: "$vvMiniProfile_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds","Profiles"],
		isNew: true,
		visible: true,
		css: `
.hohMiniProfilePopup{
	width: 340px;
	overflow: hidden;
	border: 1px solid rgba(var(--color-blue), .25);
}
.hohMiniProfileWrap{
	background-size: cover;
	background-position: 50%;
}
.hohMiniProfileHeader{
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	padding: 10px;
	background: linear-gradient(180deg, rgba(15, 22, 34, .65), rgba(15, 22, 34, .85));
}
.hohMiniProfileAvatar{
	width: 52px;
	height: 52px;
	border-radius: 4px;
	background-size: cover;
	background-position: 50%;
	flex-shrink: 0;
	margin-right: 10px;
}
.hohMiniProfileName{
	font-weight: 700;
	font-size: 1.5rem;
	color: rgb(var(--color-white));
	text-decoration: none;
	margin-right: 8px;
}
.hohMiniProfileBadge,
.hohMiniProfileDonator{
	border-radius: 3px;
	padding: 2px 6px;
	font-size: 1.1rem;
	font-weight: 600;
	color: rgb(var(--color-white));
	margin-right: 6px;
}
.hohMiniProfileDonator{
	background: rgba(var(--color-background), .85);
	color: rgb(var(--color-text));
}
.hohMiniProfileBody{
	padding: 10px;
	background: rgba(var(--color-foreground), .94);
	max-height: 290px;
	overflow-y: auto;
}
.hohMiniProfileAbout{
	font-size: 1.2rem;
	line-height: 1.4;
	max-height: 120px;
	overflow-y: auto;
	margin-bottom: 8px;
	word-break: break-word;
}
.hohMiniProfileAbout img{
	max-width: 100%;
	height: auto;
}
.hohMiniProfileSectionTitle{
	font-size: 1.1rem;
	font-weight: 700;
	color: rgb(var(--color-text-lighter));
	margin: 6px 0 4px 0;
}
.hohMiniProfileFavRow{
	display: flex;
	flex-wrap: wrap;
}
.hohMiniProfileFavItem{
	display: block;
	width: 40px;
	height: 56px;
	border-radius: 3px;
	background-size: cover;
	background-position: 50%;
	margin: 0 5px 5px 0;
}
`
	});

	exportModule({
		id: "vvMiniProfileFavourites",
		description: "$vvMiniProfileFavourites_description",
		type: "number",
		min: 1,
		max: 25,
		isDefault: 6,
		importance: 0,
		categories: ["Profiles"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvMiniProfileHoverTags",
		description: "$vvMiniProfileHoverTags_description",
		isDefault: true,
		importance: 0,
		categories: ["Profiles"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvMiniProfileShowBio",
		description: "$vvMiniProfileShowBio_description",
		isDefault: true,
		importance: 0,
		categories: ["Profiles"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvMiniProfileShowAnime",
		description: "$vvMiniProfileShowAnime_description",
		isDefault: true,
		importance: 0,
		categories: ["Profiles"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvMiniProfileShowManga",
		description: "$vvMiniProfileShowManga_description",
		isDefault: true,
		importance: 0,
		categories: ["Profiles"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvMiniProfileShowCharacters",
		description: "$vvMiniProfileShowCharacters_description",
		isDefault: false,
		importance: 0,
		categories: ["Profiles"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvMiniProfileShowStaff",
		description: "$vvMiniProfileShowStaff_description",
		isDefault: false,
		importance: 0,
		categories: ["Profiles"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvMiniMedia",
		description: "$vvMiniMedia_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds","Media"],
		isNew: true,
		visible: true,
		css: `
.hohMiniMediaPopup{
	width: 540px;
	max-width: 92vw;
	overflow: hidden;
	border: 1px solid rgba(var(--color-blue), .25);
}
.hohMiniMediaBanner{
	height: 95px;
	width: 100%;
	background-size: cover;
	background-position: 50%;
}
.hohMiniMediaContent{
	display: flex;
	padding: 12px;
	max-height: 360px;
	overflow-y: auto;
}
.hohMiniMediaLeft{
	width: 118px;
	flex-shrink: 0;
	margin-right: 12px;
}
.hohMiniMediaPoster{
	display: block;
	width: 118px;
	height: 164px;
	border-radius: 4px;
	background-size: cover;
	background-position: 50%;
	margin-bottom: 8px;
}
.hohMiniMediaMetaItem{
	margin-bottom: 5px;
	font-size: 1.1rem;
}
.hohMiniMediaMetaLabel{
	color: rgb(var(--color-text-lighter));
	font-weight: 600;
}
.hohMiniMediaMetaVal{
	color: rgb(var(--color-text));
}
.hohMiniMediaRight{
	flex: 1 1 auto;
	min-width: 0;
}
.hohMiniMediaTitle{
	display: block;
	font-size: 1.6rem;
	font-weight: 700;
	color: rgb(var(--color-text));
	text-decoration: none;
	margin-bottom: 6px;
}
.hohMiniMediaTitle:hover{
	color: rgb(var(--color-blue));
}
.hohMiniMediaGenres,
.hohMiniMediaTags{
	display: flex;
	flex-wrap: wrap;
	margin-bottom: 6px;
}
.hohMiniMediaChip,
.hohMiniMediaTag{
	font-size: 1.1rem;
	padding: 2px 7px;
	border-radius: 3px;
	margin: 0 5px 4px 0;
	background: rgb(var(--color-background));
	color: rgb(var(--color-text-lighter));
}
.hohMiniMediaChip{
	color: rgb(var(--color-blue));
}
.hohMiniMediaDesc{
	font-size: 1.2rem;
	line-height: 1.45;
	color: rgb(var(--color-text));
	max-height: 145px;
	overflow-y: auto;
	margin-bottom: 8px;
}
.hohMiniMediaSectionTitle{
	font-size: 1.1rem;
	font-weight: 700;
	color: rgb(var(--color-text-lighter));
	margin: 6px 0 4px 0;
}
.hohMiniMediaCardRow{
	display: flex;
	flex-wrap: wrap;
	margin-bottom: 4px;
}
.hohMiniMediaCard{
	display: block;
	width: 46px;
	height: 64px;
	border-radius: 3px;
	background-size: cover;
	background-position: 50%;
	margin: 0 5px 5px 0;
}
`
	});

	exportModule({
		id: "vvMiniMediaHoverActivityTitles",
		description: "$vvMiniMediaHoverActivityTitles_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds","Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvMiniMediaHoverEmbeds",
		description: "$vvMiniMediaHoverEmbeds_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds","Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvMiniMediaHoverRelations",
		description: "$vvMiniMediaHoverRelations_description",
		isDefault: true,
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvMiniMediaHideBanner",
		description: "$vvMiniMediaHideBanner_description",
		isDefault: false,
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvMiniMediaHideCover",
		description: "$vvMiniMediaHideCover_description",
		isDefault: false,
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvMiniMediaHideTags",
		description: "$vvMiniMediaHideTags_description",
		isDefault: false,
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvMiniMediaHideRelations",
		description: "$vvMiniMediaHideRelations_description",
		isDefault: false,
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvMiniMediaHideCharacters",
		description: "$vvMiniMediaHideCharacters_description",
		isDefault: false,
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvMiniMediaHideStaff",
		description: "$vvMiniMediaHideStaff_description",
		isDefault: false,
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvImageLinkPreview",
		description: "$vvImageLinkPreview_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds","Forum"],
		isNew: true,
		visible: true,
		css: `
.hohImagePreviewPopup{
	padding: 6px;
}
.hohImagePreviewImg{
	display: block;
	max-width: 420px;
	max-height: 340px;
	border-radius: 4px;
	object-fit: contain;
}
`
	});

	vvShared.registerDomPass(bindHoverTargets)
})();
