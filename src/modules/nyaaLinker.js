// Ported from Nyaa Linker by Metacor/eva (GPL-3.0), adapted for Automail.
;(function(){
	const BUTTON_CLASS = "hohNyaaBtn";
	let hotkeyBound = false;
	let observer = null;
	let scheduled = false;

	const removeNyaaButtons = function(){
		document.querySelectorAll("." + BUTTON_CLASS).forEach(button => button.remove())
	};

	const getAniListTitles = function(){
		let romaji = "";
		let english = "";
		let genres = "";
		let labelEls = document.querySelectorAll(".sidebar .type");
		if(!labelEls.length){
			labelEls = document.querySelectorAll(".type")
		}
		labelEls.forEach(labelEl => {
			const label = labelEl.textContent.trim();
			const valueEl = labelEl.nextElementSibling || (labelEl.parentNode ? labelEl.parentNode.children[1] : null);
			if(!valueEl){
				return
			}
			let value = valueEl.textContent.trim();
			if(!value || value === "N/A" || value === "—"){
				value = ""
			}
			if(/^romaji/i.test(label)){
				romaji = value
			}
			else if(/^english/i.test(label)){
				english = value
			}
			else if(/^genres/i.test(label)){
				genres = value
			}
		});
		return {romaji, english, genres}
	};

	const getBaseTitle = function(baseTitle){
		const hasPart = /\bpart\s/i;
		const hasEndPunc = /[?!.]$/;
		const hasSeason = /\bseason\b/i;
		const hasNum = /\b\d+(?:st|nd|rd|th)\b/i;
		const hasWord = /\b(?:(?:the\s+)?final|first|second|third|fourth|fifth)\b/i;

		baseTitle = baseTitle
			.replace(/\([^)]*\)/g,"")
			.replace(/\[[^\]]*\]/g,"")
			.replace(/\{[^}]*\}/g,"")
			.replace(/([♡♥☆★♪∞])(?=\w)/g," ")
			.replace(/[♡♥☆★♪∞](?!\w)/g,"")
			.trim();

		if(baseTitle.includes(": ")){
			const prefix = baseTitle.split(": ").shift().trim();
			if(prefix.length >= 3){
				baseTitle = prefix
			}
		}
		if(baseTitle.includes(" - ")){
			baseTitle = baseTitle.split(" - ").pop().trim()
		}
		if(hasPart.test(baseTitle)){
			baseTitle = baseTitle.split(hasPart).shift().trim()
		}
		if(hasSeason.test(baseTitle)){
			const matches = [];
			const numMatch = baseTitle.match(hasNum);
			const wordMatch = baseTitle.match(hasWord);
			if(numMatch){
				matches.push(numMatch)
			}
			if(wordMatch){
				matches.push(wordMatch)
			}
			if(matches.length){
				const index = Math.min.apply(null,matches.map(match => match.index));
				baseTitle = baseTitle.slice(0,index).trim()
			}
			else{
				const seasonMatch = baseTitle.match(hasSeason);
				if(seasonMatch){
					baseTitle = baseTitle.slice(0,seasonMatch.index).trim()
				}
			}
		}
		while(hasEndPunc.test(baseTitle)){
			baseTitle = baseTitle.slice(0,-1).trim()
		}
		return baseTitle
	};

	const getQuery = function(romaji,english,queryType){
		romaji = String(romaji || "").replace(/"/g,"").trim();
		english = String(english || "").replace(/"/g,"").trim();
		if(!romaji && english){
			romaji = english
		}
		if(!romaji){
			return ""
		}
		let query = romaji;
		if(english && romaji.toLowerCase() !== english.toLowerCase()){
			const baseRomaji = getBaseTitle(romaji) || romaji;
			const baseEnglish = getBaseTitle(english) || english;
			if(queryType === "fuzzy"){
				query = romaji
			}
			else{
				let terms;
				if(queryType === "base"){
					terms = [baseRomaji,baseEnglish]
				}
				else if(queryType === "exact"){
					terms = [romaji,english]
				}
				else{
					terms = [romaji,english,baseRomaji,baseEnglish]
				}
				query = [...new Set(terms.filter(Boolean))].map(term => '"' + term + '"').join("|")
			}
		}
		const customText = String(useScripts.nyaaCustomText || "").trim();
		if(useScripts.nyaaIncludeCustomText && customText){
			query += " " + customText
		}
		return query
	};

	const buildNyaaUrl = function(titles,isSpicy,queryType){
		const isManga = location.pathname.indexOf("/manga/") === 0;
		let category = String(useScripts.nyaaCategory || "1_2");
		if(isManga){
			const mangaCategories = {"0_0": "3_0","1_2": "3_1","1_3": "3_2","1_4": "3_3"};
			category = mangaCategories[category] || "3_1"
		}
		let host = "nyaa.si";
		if(isSpicy){
			host = "sukebei.nyaa.si";
			category = isManga ? "0_0" : "1_1"
		}
		const params = new URLSearchParams();
		params.set("f",String(useScripts.nyaaFilter || "0"));
		params.set("c",category);
		params.set("q",getQuery(titles.romaji,titles.english,queryType || useScripts.nyaaQuery || "default"));
		params.set("s",String(useScripts.nyaaSort || "seeders"));
		params.set("o",String(useScripts.nyaaOrder || "desc"));
		return "https://" + host + "/?" + params.toString()
	};

	const ensureNyaaButton = function(){
		if(!useScripts.nyaaLinker){
			removeNyaaButtons();
			return
		}
		if(!/^\/(anime|manga)\/\d+/.test(location.pathname)){
			removeNyaaButtons();
			return
		}
		const mediaMatch = location.pathname.match(/^\/(anime|manga)\/(\d+)/);
		const mediaKey = mediaMatch[1] + ":" + mediaMatch[2];
		const cover = document.querySelector(".cover-wrap-inner");
		if(!cover){
			return
		}
		let button = cover.querySelector("." + BUTTON_CLASS);
		if(button && button.dataset.mediaKey !== mediaKey){
			button.remove();
			button = null
		}
		const titles = getAniListTitles();
		if(!titles.romaji && !titles.english){
			return
		}
		const isSpicy = /hentai/i.test(titles.genres);
		if(isSpicy && useScripts.SFWmode){
			removeNyaaButtons();
			return
		}
		const url = buildNyaaUrl(titles,isSpicy);
		if(button && button.parentNode !== cover){
			button.remove();
			button = null
		}
		if(!button){
			removeNyaaButtons();
			button = create("a",BUTTON_CLASS,false,cover);
			button.target = "_blank";
			button.rel = "noopener noreferrer";
			button.dataset.hohAllowPiracy = "true";
			button.dataset.mediaKey = mediaKey
		}
		if(button.dataset.hohAllowPiracy !== "true"){
			button.dataset.hohAllowPiracy = "true"
		}
		const label = translate(isSpicy ? "$nyaaLinker_searchSukebei" : "$nyaaLinker_searchNyaa");
		if(button.textContent !== label){
			button.textContent = label
		}
		if(button.getAttribute("href") !== url){
			button.setAttribute("href",url)
		}
		if(button.title !== label){
			button.title = label
		}
		const display = useScripts.nyaaHideButton ? "none" : "";
		if(button.style.display !== display){
			button.style.display = display
		}
		if(cover.lastElementChild !== button){
			cover.appendChild(button)
		}
	};

	const scheduleEnsure = function(){
		if(scheduled){
			return
		}
		scheduled = true;
		setTimeout(() => {
			scheduled = false;
			ensureNyaaButton()
		},100)
	};

	const startObserver = function(){
		if(observer){
			return
		}
		const root = document.body;
		if(!root){
			setTimeout(startObserver,200);
			return
		}
		observer = new MutationObserver(scheduleEnsure);
		observer.observe(root,{childList: true, characterData: true, subtree: true});
		ensureNyaaButton()
	};

	const bindHotkey = function(){
		if(hotkeyBound){
			return
		}
		hotkeyBound = true;
		document.addEventListener("keydown",event => {
			if(!useScripts.nyaaLinker || event.isComposing || event.repeat){
				return
			}
			if(!/^\/(anime|manga)\/\d+/.test(location.pathname)){
				return
			}
			const target = event.target;
			if(target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)){
				return
			}
			const hotkey = String(useScripts.nyaaHotkey || "").trim().toLowerCase().charAt(0);
			if(!hotkey || String(event.key || "").toLowerCase() !== hotkey){
				return
			}
			const modifier = String(useScripts.nyaaHotkeyModifier || "");
			if(modifier){
				if(!event[modifier]){
					return
				}
			}
			else if(event.ctrlKey || event.shiftKey || event.altKey || event.metaKey){
				return
			}
			const button = document.querySelector("." + BUTTON_CLASS);
			if(!button){
				return
			}
			const titles = getAniListTitles();
			const isSpicy = /hentai/i.test(titles.genres);
			if(isSpicy && useScripts.SFWmode){
				return
			}
			const hotkeyQuery = String(useScripts.nyaaHotkeyQuery || "inherit");
			const queryType = hotkeyQuery === "inherit" ? useScripts.nyaaQuery : hotkeyQuery;
			const url = buildNyaaUrl(titles,isSpicy,queryType);
			const previousHref = button.getAttribute("href");
			button.setAttribute("href",url);
			const maintainFocus = Boolean(useScripts.nyaaMaintainFocus);
			event.preventDefault();
			button.dispatchEvent(new MouseEvent("click",{
				bubbles: true,
				cancelable: true,
				view: window,
				ctrlKey: maintainFocus,
				metaKey: maintainFocus
			}));
			if(previousHref !== null){
				button.setAttribute("href",previousHref)
			}
			else{
				ensureNyaaButton()
			}
		},true)
	};

	exportModule({
		id: "nyaaLinker",
		description: "$nyaaLinker_description",
		extendedDescription: "$nyaaLinker_extendedDescription",
		isDefault: true,
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true,
		urlMatch: function(url){
			return /^https:\/\/anilist\.co\/(anime|manga)\/\d+/.test(url)
		},
		code: function(){
			bindHotkey();
			startObserver();
			ensureNyaaButton()
		},
		css: `
.${BUTTON_CLASS}{
	display: flex;
	align-items: center;
	justify-content: center;
	height: 35px;
	margin-bottom: 20px;
	border-radius: 3px;
	background: rgb(var(--color-blue));
	color: rgb(var(--color-white)) !important;
	font-size: 1.3rem;
	font-weight: 500;
	text-decoration: none;
}
.${BUTTON_CLASS}:hover{
	filter: brightness(1.08);
}
`
	});

	exportModule({
		id: "nyaaFilter",
		description: "$nyaaFilter_description",
		type: "select",
		values: ["0","1","2"],
		displayValues: ["$nyaaFilter_0","$nyaaFilter_1","$nyaaFilter_2"],
		isDefault: "0",
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "nyaaCategory",
		description: "$nyaaCategory_description",
		type: "select",
		values: ["1_2","1_3","1_4","0_0"],
		displayValues: ["$nyaaCategory_1_2","$nyaaCategory_1_3","$nyaaCategory_1_4","$nyaaCategory_0_0"],
		isDefault: "1_2",
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "nyaaQuery",
		description: "$nyaaQuery_description",
		type: "select",
		values: ["default","fuzzy","exact","base"],
		displayValues: ["$nyaaQuery_default","$nyaaQuery_fuzzy","$nyaaQuery_exact","$nyaaQuery_base"],
		isDefault: "default",
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "nyaaSort",
		description: "$nyaaSort_description",
		type: "select",
		values: ["seeders","comments","size","id","leechers","downloads"],
		displayValues: ["$nyaaSort_seeders","$nyaaSort_comments","$nyaaSort_size","$nyaaSort_id","$nyaaSort_leechers","$nyaaSort_downloads"],
		isDefault: "seeders",
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "nyaaOrder",
		description: "$nyaaOrder_description",
		type: "select",
		values: ["desc","asc"],
		displayValues: ["$nyaaOrder_desc","$nyaaOrder_asc"],
		isDefault: "desc",
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "nyaaIncludeCustomText",
		description: "$nyaaIncludeCustomText_description",
		isDefault: false,
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "nyaaCustomText",
		description: "$nyaaCustomText_description",
		type: "text",
		isDefault: "",
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "nyaaHideButton",
		description: "$nyaaHideButton_description",
		isDefault: false,
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "nyaaHotkey",
		description: "$nyaaHotkey_description",
		type: "text",
		isDefault: "",
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "nyaaHotkeyModifier",
		description: "$nyaaHotkeyModifier_description",
		type: "select",
		values: ["","shiftKey","ctrlKey","altKey"],
		displayValues: ["$nyaaModifier_none","$nyaaModifier_shiftKey","$nyaaModifier_ctrlKey","$nyaaModifier_altKey"],
		isDefault: "",
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "nyaaHotkeyQuery",
		description: "$nyaaHotkeyQuery_description",
		type: "select",
		values: ["inherit","default","fuzzy","exact","base"],
		displayValues: ["$nyaaQuery_inherit","$nyaaQuery_default","$nyaaQuery_fuzzy","$nyaaQuery_exact","$nyaaQuery_base"],
		isDefault: "inherit",
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "nyaaMaintainFocus",
		description: "$nyaaMaintainFocus_description",
		isDefault: false,
		importance: 0,
		categories: ["Media"],
		isNew: true,
		visible: true
	})
})();
