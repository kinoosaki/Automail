void (function(){
	const IMPORT_FLAG = "hohVoidVerifiedImportVersion";
	const IMPORT_VERSION = 1;
	const HOST_CONFIG_KEY = "hohImageHostConfig";
	const VERIFIED_USERS_KEY = "hohVerifiedUsers";
	const COLLAPSED_KEY = "hohCollapsedReplies";
	const GIF_KEY = "hohGifKeyboard";
	const DRAFTS_KEY = "hohMarkdownDrafts";

	const SETTING_MAP = [
		["copyColorFromProfile","vvCopyProfileColor","boolean"],
		["toasterEnabled","vvToastEnabled","boolean"],
		["gifKeyboardEnabled","vvGifKeyboard","boolean"],
		["gifKeyboardLikeButtonsEnabled","vvGifLikeButtons","boolean"],
		["markdownHotkeys","vvMarkdownShortcuts","boolean"],
		["collapsibleReplies","vvCollapseReplies","boolean"],
		["rememberCollapsedReplies","vvRememberCollapsed","boolean"],
		["imagePreviewEnabled","vvImageLinkPreview","boolean"],
		["miniMediaEnabled","vvMiniMedia","boolean"],
		["miniProfileEnabled","vvMiniProfile","boolean"],
		["replyToEnabled","vvReplyTo","boolean"],
		["replyDirectLinksEnabled","vvDirectReplyLinks","boolean"],
		["scrollToReplyEnabled","vvScrollToReply","boolean"],
		["activityTimestampTooltipsEnabled","vvTimestampTooltips","boolean"],
		["markdownTaskbarEnabled","vvMarkdownTaskbar","boolean"],
		["pasteImagesToHostService","vvClipboardUpload","boolean"],
		["pasteEnabled","vvWrapPastedImages","boolean"],
		["colorUserReplies","vvColorReplyLinks","boolean"],
		["colorUserActivity","vvColorActivityLinks","boolean"],
		["enabledForUsername","vvVerifiedSigns","boolean"],
		["highlightEnabled","vvHighlightActivity","boolean"],
		["highlightEnabledForReplies","vvHighlightReplies","boolean"],
		["highlightSize","vvHighlightSize","text"],
		["defaultSign","vvVerifiedSign","text"]
	];

	const MINI_MEDIA_MAP = {
		hoverEmbeds: "vvMiniMediaHoverEmbeds",
		hoverRelations: "vvMiniMediaHoverRelations",
		hoverActivityTitles: "vvMiniMediaHoverActivityTitles",
		hideBanner: "vvMiniMediaHideBanner",
		hideCover: "vvMiniMediaHideCover",
		hideTags: "vvMiniMediaHideTags",
		hideRelations: "vvMiniMediaHideRelations",
		hideCharacters: "vvMiniMediaHideCharacters",
		hideStaff: "vvMiniMediaHideStaff"
	};

	const MINI_PROFILE_MAP = {
		hoverTags: "vvMiniProfileHoverTags",
		displayBio: "vvMiniProfileShowBio",
		displayAnime: "vvMiniProfileShowAnime",
		displayManga: "vvMiniProfileShowManga",
		displayCharacters: "vvMiniProfileShowCharacters",
		displayStaff: "vvMiniProfileShowStaff"
	};

	const HOTKEY_DESCRIPTIONS = {
		"Bold": "bold",
		"Italic": "italic",
		"Strikethrough": "strike",
		"Spoiler!": "spoiler",
		"Center": "center",
		"Code": "code",
		"Code block": "codeBlock",
		"Quote": "quote",
		"Header": "header",
		"Unordered List": "unorderedList",
		"Ordered List": "orderedList",
		"Youtube Video": "youtube",
		"WebM Video": "webm",
		"Link": "link",
		"Image": "image"
	};

	const DATE_FORMATS = ["dd/mm/yyyy","mm/dd/yyyy","yyyy-mm-dd","dd.mm.yyyy"];
	const IMAGE_HOSTS = ["catbox","imgbb","imgur"];

	const readJson = function(key,fallback){
		try{
			const raw = localStorage.getItem(key);
			return raw ? JSON.parse(raw) : fallback
		}
		catch(e){
			return fallback
		}
	};

	const writeJson = function(key,value){
		try{
			localStorage.setItem(key,JSON.stringify(value));
			return true
		}
		catch(e){
			return false
		}
	};

	const readValue = function(entry){
		if(entry && typeof entry === "object" && hasOwn(entry,"value")){
			return entry.value
		}
		return entry
	};

	const normalizeImportData = function(raw){
		if(!raw || typeof raw !== "object"){
			return null
		}
		if(raw.configs && typeof raw.configs === "object" && !raw.settings){
			raw = raw.configs
		}
		const data = {
			settings: raw.settings !== undefined ? raw.settings : raw["void-verified-settings"],
			imageHostConfig: raw.imageHostConfig !== undefined ? raw.imageHostConfig : raw["void-verified-image-host-config"],
			miniMediaConfig: raw.miniMediaConfig !== undefined ? raw.miniMediaConfig : raw["void-verified-mini-media-config"],
			miniProfileConfig: raw.miniProfileConfig !== undefined ? raw.miniProfileConfig : raw["void-verified-mini-profile-config"],
			timeConfig: raw.timeConfig !== undefined ? raw.timeConfig : raw["void-verified-time-config"],
			verifiedUSers: raw.verifiedUSers !== undefined ? raw.verifiedUSers : raw["void-verified-users"],
			markdownHotkeys: raw.markdownHotkeys !== undefined ? raw.markdownHotkeys : raw["void-markdown-hotkeys"]
		};
		if(!data.settings && (raw.copyColorFromProfile !== undefined || raw.enabledForUsername !== undefined)){
			data.settings = raw
		}
		return data
	};

	const collectStoredData = function(){
		const data = {};
		const settings = readJson("void-verified-settings",null);
		if(settings){
			data.settings = settings
		}
		const host = readJson("void-verified-image-host-config",null);
		if(host){
			data.imageHostConfig = host
		}
		const miniMedia = readJson("void-verified-mini-media-config",null);
		if(miniMedia){
			data.miniMediaConfig = miniMedia
		}
		const miniProfile = readJson("void-verified-mini-profile-config",null);
		if(miniProfile){
			data.miniProfileConfig = miniProfile
		}
		const time = readJson("void-verified-time-config",null);
		if(time){
			data.timeConfig = time
		}
		const users = readJson("void-verified-users",null);
		if(Array.isArray(users)){
			data.verifiedUSers = users
		}
		const hotkeys = readJson("void-markdown-hotkeys",null);
		if(hotkeys){
			data.markdownHotkeys = hotkeys
		}
		return data
	};

	const applySettings = function(settings){
		let changes = 0;
		if(!settings || typeof settings !== "object"){
			return changes
		}
		SETTING_MAP.forEach(mapping => {
			const vvKey = mapping[0];
			const kinolistId = mapping[1];
			const type = mapping[2];
			if(!hasOwn(settings,vvKey)){
				return
			}
			const value = readValue(settings[vvKey]);
			if(value === undefined || value === null){
				return
			}
			useScripts[kinolistId] = type === "boolean" ? Boolean(value) : String(value);
			changes++
		});
		return changes
	};

	const applyImageHost = function(host,settings){
		const current = readJson(HOST_CONFIG_KEY,{}) || {};
		let changes = 0;
		if(host && typeof host === "object"){
			if(host.selectedHost && IMAGE_HOSTS.includes(host.selectedHost) && current.selectedHost !== host.selectedHost){
				current.selectedHost = host.selectedHost;
				changes++
			}
			const configurations = host.configurations || {};
			if(configurations.imgbb && configurations.imgbb.apiKey && current.imgbbApiKey !== configurations.imgbb.apiKey){
				current.imgbbApiKey = String(configurations.imgbb.apiKey);
				changes++
			}
			if(configurations.imgur && configurations.imgur.clientId && current.imgurClientId !== configurations.imgur.clientId){
				current.imgurClientId = String(configurations.imgur.clientId);
				changes++
			}
			if(configurations.catbox && configurations.catbox.userHash && current.catboxUserhash !== configurations.catbox.userHash){
				current.catboxUserhash = String(configurations.catbox.userHash);
				changes++
			}
		}
		if(settings && typeof settings === "object"){
			const wrapWithLink = readValue(settings.pasteWrapImagesWithLink);
			if(typeof wrapWithLink === "boolean" && current.wrapWithLink !== wrapWithLink){
				current.wrapWithLink = wrapWithLink;
				changes++
			}
			const usePercentage = readValue(settings.pasteImageUnitIsPercentage);
			if(typeof usePercentage === "boolean" && current.usePercentage !== usePercentage){
				current.usePercentage = usePercentage;
				changes++
			}
			const imageWidth = readValue(settings.pasteImageWidthValue);
			if(imageWidth !== undefined && imageWidth !== null && String(imageWidth).trim() && current.imageWidth !== String(imageWidth).trim()){
				current.imageWidth = String(imageWidth).trim();
				changes++
			}
		}
		if(changes){
			writeJson(HOST_CONFIG_KEY,current)
		}
		return changes
	};

	const applyMiniMedia = function(config){
		let changes = 0;
		if(!config || typeof config !== "object"){
			return changes
		}
		Object.keys(MINI_MEDIA_MAP).forEach(key => {
			if(typeof config[key] !== "boolean"){
				return
			}
			const kinolistId = MINI_MEDIA_MAP[key];
			if(useScripts[kinolistId] !== config[key]){
				useScripts[kinolistId] = config[key];
				changes++
			}
		});
		return changes
	};

	const applyMiniProfile = function(config){
		let changes = 0;
		if(!config || typeof config !== "object"){
			return changes
		}
		Object.keys(MINI_PROFILE_MAP).forEach(key => {
			if(typeof config[key] !== "boolean"){
				return
			}
			const kinolistId = MINI_PROFILE_MAP[key];
			if(useScripts[kinolistId] !== config[key]){
				useScripts[kinolistId] = config[key];
				changes++
			}
		});
		if(config.numberOfFavourites !== undefined && config.numberOfFavourites !== null){
			const count = Math.min(25,Math.max(1,parseInt(config.numberOfFavourites,10) || 6));
			if(useScripts.vvMiniProfileFavourites !== count){
				useScripts.vvMiniProfileFavourites = count;
				changes++
			}
		}
		return changes
	};

	const applyMarkdownHotkeys = function(config){
		let changes = 0;
		if(!config){
			return changes
		}
		const mappings = Array.isArray(config.mappings) ? config.mappings : (Array.isArray(config) ? config : null);
		if(!mappings){
			return changes
		}
		const existing = readJson("hohMarkdownHotkeys",{});
		const custom = (existing && typeof existing === "object") ? existing : {};
		mappings.forEach(mapping => {
			if(!mapping || !mapping.key || !mapping.description){
				return
			}
			const kinolistId = HOTKEY_DESCRIPTIONS[mapping.description];
			if(!kinolistId){
				return
			}
			const key = String(mapping.key).toLowerCase();
			if(custom[kinolistId] !== key){
				custom[kinolistId] = key;
				changes++
			}
		});
		if(changes){
			writeJson("hohMarkdownHotkeys",custom)
		}
		return changes
	};

	const applyTime = function(config){
		let changes = 0;
		if(!config || typeof config !== "object"){
			return changes
		}
		if(DATE_FORMATS.includes(config.dateFormat) && useScripts.vvDateFormat !== config.dateFormat){
			useScripts.vvDateFormat = config.dateFormat;
			changes++
		}
		if(typeof config.use12HourFormat === "boolean" && useScripts.vvUse12Hour !== config.use12HourFormat){
			useScripts.vvUse12Hour = config.use12HourFormat;
			changes++
		}
		return changes
	};

	const applyVerifiedUsers = function(vvUsers){
		if(!Array.isArray(vvUsers) || !vvUsers.length){
			return 0
		}
		const existing = readJson(VERIFIED_USERS_KEY,[]);
		const list = Array.isArray(existing) ? existing.slice() : [];
		const names = new Set(list.filter(user => user && user.username).map(user => user.username.toLowerCase()));
		let changes = 0;
		vvUsers.forEach(user => {
			if(!user || !user.username || names.has(user.username.toLowerCase())){
				return
			}
			names.add(user.username.toLowerCase());
			list.push({
				id: user.id || null,
				username: user.username,
				color: user.color || "",
				colorOverride: user.colorOverride || "",
				sign: user.sign || "",
				copyColorFromProfile: user.copyColorFromProfile !== false,
				enabledForUsername: user.enabledForUsername === true,
				highlightEnabled: user.highlightEnabled === true,
				highlightEnabledForReplies: user.highlightEnabledForReplies === true,
				colorUserActivity: user.colorUserActivity === true,
				colorUserReplies: user.colorUserReplies === true
			});
			changes++
		});
		if(changes){
			writeJson(VERIFIED_USERS_KEY,list)
		}
		return changes
	};

	const applyCollapsedReplies = function(){
		const source = readJson("void-verified-collapsed-comments",null) || readJson("void-verified-collapsed-containers",null);
		if(!Array.isArray(source) || !source.length){
			return 0
		}
		const existing = readJson(COLLAPSED_KEY,[]);
		const map = new Map();
		(Array.isArray(existing) ? existing : []).forEach(entry => {
			if(entry && entry.id){
				map.set(Number(entry.id),entry)
			}
		});
		let changes = 0;
		source.forEach(entry => {
			if(!entry){
				return
			}
			const rawId = entry.id !== undefined ? entry.id : entry.replyId;
			if(rawId === undefined || rawId === null){
				return
			}
			const id = Number(rawId);
			const collapsed = Boolean(entry.isCollapsed !== undefined ? entry.isCollapsed : entry.collapsed);
			const current = map.get(id);
			if(!current || current.collapsed !== collapsed){
				map.set(id,{id: id,collapsed: collapsed});
				changes++
			}
		});
		if(changes){
			writeJson(COLLAPSED_KEY,[...map.values()])
		}
		return changes
	};

	const applyGifKeyboard = function(){
		const source = readJson("void-verified-gif-keyboard",null) || readJson("void-verified-gif-keyboard-config",null);
		if(!source || typeof source !== "object"){
			return 0
		}
		const gifs = Array.isArray(source.gifs) ? source.gifs : [];
		const images = Array.isArray(source.images) ? source.images : [];
		if(!gifs.length && !images.length){
			return 0
		}
		const existing = readJson(GIF_KEY,null);
		const merged = (existing && typeof existing === "object") ? existing : {gifs: [],images: [],size: 0};
		merged.gifs = Array.isArray(merged.gifs) ? merged.gifs : [];
		merged.images = Array.isArray(merged.images) ? merged.images : [];
		let changes = 0;
		gifs.concat(images).forEach(url => {
			if(typeof url !== "string" || merged.gifs.includes(url) || merged.images.includes(url)){
				return
			}
			if(/\.gif(\?.*)?$/i.test(url)){
				merged.gifs.push(url)
			}
			else{
				merged.images.push(url)
			}
			changes++
		});
		if(!merged.size){
			merged.size = source.gifSize || source.size || 240
		}
		if(changes){
			writeJson(GIF_KEY,merged)
		}
		return changes
	};

	const applyDrafts = function(){
		const source = readJson("void-verified-markdown-drafts",null);
		if(!Array.isArray(source) || !source.length){
			return 0
		}
		const existing = readJson(DRAFTS_KEY,[]);
		const list = Array.isArray(existing) ? existing.slice() : [];
		const titles = new Set(list.filter(draft => draft && draft.title).map(draft => draft.title));
		let changes = 0;
		source.forEach(draft => {
			if(!draft || typeof draft.content !== "string"){
				return
			}
			const title = draft.name || draft.title || "VoidVerified draft";
			if(titles.has(title)){
				return
			}
			titles.add(title);
			list.push({title: title,content: draft.content});
			changes++
		});
		if(changes){
			writeJson(DRAFTS_KEY,list)
		}
		return changes
	};

	const applyAll = function(raw){
		const data = normalizeImportData(raw);
		if(!data){
			return 0
		}
		let changes = applySettings(data.settings);
		changes += applyImageHost(data.imageHostConfig,data.settings);
		changes += applyMiniMedia(data.miniMediaConfig);
		changes += applyMiniProfile(data.miniProfileConfig);
		changes += applyTime(data.timeConfig);
		changes += applyVerifiedUsers(data.verifiedUSers);
		changes += applyMarkdownHotkeys(data.markdownHotkeys);
		changes += applyCollapsedReplies();
		changes += applyGifKeyboard();
		changes += applyDrafts();
		if(changes){
			useScripts.save()
		}
		return changes
	};

	const openImportModal = function(){
		const box = createDisplayBox("min-width:480px;max-width:720px;",translate("$vv_importConfigTitle"));
		create("p",false,translate("$vv_importConfigIntro"),box,"font-size:1.3rem;");
		create("p",false,translate("$vv_importConfigOverwriteWarning"),box,"font-size:1.2rem;color:rgb(var(--color-orange, 247, 154, 99));");

		const fileRow = create("p",false,false,box,"display:flex;align-items:center;margin-bottom:10px;");
		create("label",false,translate("$vv_importConfigFileLabel"),fileRow,"width:110px;flex-shrink:0;font-size:1.3rem;");
		const fileInput = create("input",false,false,fileRow);
		fileInput.type = "file";
		fileInput.accept = ".json,application/json";

		const textarea = create("textarea","hohVvImportTextarea",false,box);
		textarea.placeholder = translate("$vv_importConfigPasteLabel");

		const status = create("p",false,"",box,"font-size:1.2rem;color:rgb(var(--color-text-lighter));");

		fileInput.onchange = function(){
			const file = fileInput.files && fileInput.files[0];
			if(!file){
				return
			}
			const reader = new FileReader();
			reader.onload = function(){
				textarea.value = String(reader.result || "");
				status.textContent = file.name
			};
			reader.onerror = function(){
				status.textContent = translate("$vv_importConfigError")
			};
			reader.readAsText(file)
		};

		const importBtn = create("button",["button","hohButton"],translate("$vv_importConfigButton"),box);
		importBtn.type = "button";
		importBtn.onclick = function(){
			let parsed;
			try{
				parsed = JSON.parse(textarea.value)
			}
			catch(e){
				status.textContent = translate("$vv_importConfigError");
				return
			}
			const count = applyAll(parsed);
			if(!count){
				status.textContent = translate("$vv_importConfigEmpty");
				return
			}
			status.textContent = translate("$vv_importConfigSuccess",count);
			if(typeof vvShared !== "undefined"){
				vvShared.toast.success(translate("$vv_importConfigSuccess",count))
			}
			setTimeout(() => location.reload(),1000)
		}
	};

	const attachImportButton = function(attempts){
		if(location.pathname !== "/settings/apps"){
			return
		}
		const hohSettings = document.getElementById("hohSettings");
		if(!hohSettings){
			if(attempts < 30){
				setTimeout(() => attachImportButton(attempts + 1),150)
			}
			return
		}
		if(hohSettings.querySelector(".hohVvImportBtn")){
			return
		}
		hohSettings.querySelectorAll(".hohSetting").forEach(row => {
			const input = row.querySelector("input, select");
			if(input && input.targetSetting === "vvDateFormat"){
				const btn = create("button",["button","hohButton","hohVvImportBtn"],translate("$vv_importConfigButtonShort"),row);
				btn.type = "button";
				btn.onclick = openImportModal
			}
		})
	};

	const hasAnyStoredData = function(){
		try{
			return [
				"void-verified-settings",
				"void-verified-image-host-config",
				"void-verified-mini-media-config",
				"void-verified-mini-profile-config",
				"void-verified-time-config",
				"void-verified-users",
				"void-verified-collapsed-comments",
				"void-verified-collapsed-containers",
				"void-verified-gif-keyboard",
				"void-verified-gif-keyboard-config",
				"void-verified-markdown-drafts",
				"void-markdown-hotkeys"
			].some(key => localStorage.getItem(key) !== null)
		}
		catch(e){
			return false
		}
	};

	try{
		const savedSettings = readJson("hohSettings",{}) || {};
		const hasCustomVvSettings = Object.keys(savedSettings).some(key => key.indexOf("vv") === 0);
		if(!localStorage.getItem(IMPORT_FLAG) && !hasCustomVvSettings && hasAnyStoredData()){
			applyAll(collectStoredData());
			localStorage.setItem(IMPORT_FLAG,String(IMPORT_VERSION))
		}
	}
	catch(e){
		// ignore storage errors
	}

	exportModule({
		id: "vvImportSettings",
		description: "$vvImportSettings_description",
		isDefault: true,
		importance: 0,
		categories: ["Script"],
		isNew: true,
		visible: false,
		urlMatch: function(url){
			return url === "https://anilist.co/settings/apps"
		},
		code: function(){
			attachImportButton(0)
		},
		css: `
.hohVvImportTextarea{
	width: 100%;
	min-height: 140px;
	box-sizing: border-box;
	background: rgb(var(--color-foreground));
	color: rgb(var(--color-text));
	border: 1px solid rgba(var(--color-blue), .3);
	border-radius: 4px;
	padding: 8px;
	font-family: monospace;
	font-size: 1.2rem;
	resize: vertical;
}
.hohVvImportBtn{
	margin: 0 0 0 10px !important;
	padding: 3px 10px !important;
	font-size: 1.2rem !important;
}
`
	});
})();
