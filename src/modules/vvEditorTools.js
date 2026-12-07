void (function(){
	const HOST_CONFIG_KEY = "hohImageHostConfig";
	const GIF_STORAGE_KEY = "hohGifKeyboard";
	const LEGACY_GIF_KEY = "void-verified-gif-keyboard";
	const LEGACY_GIF_KEY_ALT = "void-verified-gif-keyboard-config";
	const DRAFTS_KEY = "hohMarkdownDrafts";
	const HOTKEYS_KEY = "hohMarkdownHotkeys";

	const parseJsonSafe = function(text){
		try{
			return JSON.parse(text || "{}")
		}
		catch(e){
			return null
		}
	};

	const loadJson = function(key,fallback){
		try{
			const raw = localStorage.getItem(key);
			return raw ? JSON.parse(raw) : fallback
		}
		catch(e){
			return fallback
		}
	};

	const saveJson = function(key,value){
		try{
			localStorage.setItem(key,JSON.stringify(value))
		}
		catch(e){
			// ignore storage errors
		}
	};

	const getHostConfig = function(){
		const stored = loadJson(HOST_CONFIG_KEY,{});
		return {
			selectedHost: stored.selectedHost || "catbox",
			catboxUserhash: stored.catboxUserhash || "",
			imgbbApiKey: stored.imgbbApiKey || "",
			imgurClientId: stored.imgurClientId || "",
			wrapWithLink: Boolean(stored.wrapWithLink),
			wrapWithImgTag: stored.wrapWithImgTag !== false,
			imageWidth: stored.imageWidth || "420",
			usePercentage: Boolean(stored.usePercentage)
		}
	};

	const setHostConfig = function(patch){
		const next = Object.assign(getHostConfig(),patch);
		saveJson(HOST_CONFIG_KEY,next);
		return next
	};

	const syncTaskbarWidthDisplays = function(){
		const hostCfg = getHostConfig();
		const width = parseInt(hostCfg.imageWidth,10) || 420;
		const displayWidth = hostCfg.usePercentage ? Math.min(width,100) : width;
		document.querySelectorAll(".hohTaskbarWidth").forEach(wrap => {
			const value = wrap.querySelector(".hohTaskbarValue");
			const range = wrap.querySelector(".hohTaskbarRange");
			const unit = wrap.querySelector(".hohTaskbarUnit");
			if(value){
				value.textContent = String(displayWidth)
			}
			if(range){
				range.max = hostCfg.usePercentage ? "100" : "1000";
				range.value = String(displayWidth)
			}
			if(unit){
				unit.textContent = hostCfg.usePercentage ? "%" : "px"
			}
		})
	};

	const formatImageMarkdown = function(url,customWidth){
		const cfg = getHostConfig();
		const widthVal = customWidth !== undefined ? customWidth : cfg.imageWidth;
		const suffix = cfg.usePercentage ? (Math.min(parseInt(widthVal,10) || 100,100) + "%") : (parseInt(widthVal,10) ? String(parseInt(widthVal,10)) : "");
		const imgTag = cfg.wrapWithImgTag ? ("img" + suffix + "(" + url + ")") : url;
		if(cfg.wrapWithLink){
			return "[" + imgTag + "](" + url + ")"
		}
		return imgTag
	};

	const insertTextAtCursor = function(textarea,text){
		if(!textarea){
			return
		}
		const start = typeof textarea.selectionStart === "number" ? textarea.selectionStart : textarea.value.length;
		const end = typeof textarea.selectionEnd === "number" ? textarea.selectionEnd : textarea.value.length;
		const before = textarea.value.slice(0,start);
		const after = textarea.value.slice(end);
		textarea.value = before + text + after;
		const cursorPos = start + text.length;
		textarea.selectionStart = cursorPos;
		textarea.selectionEnd = cursorPos;
		textarea.focus();
		textarea.dispatchEvent(new Event("input",{bubbles: true}))
	};

	const IMAGE_URL_REGEX = /https?:\/\/[^\s<>"'()]+\.(?:png|jpe?g|gif|webp)(?:\?[^\s<>"'()]*)?/gi;

	const wrapPastedImageLinks = function(text){
		if(!text || !useScripts.vvWrapPastedImages){
			return null
		}
		let changed = false;
		const transformed = text.replace(IMAGE_URL_REGEX,(match,offset,whole) => {
			const before = offset > 0 ? whole.charAt(offset - 1) : "";
			const after = whole.charAt(offset + match.length);
			if(before === "(" && after === ")"){
				return match
			}
			changed = true;
			return formatImageMarkdown(match)
		});
		return changed ? transformed : null
	};

	const fileToBase64 = function(file){
		return new Promise((resolve,reject) => {
			const reader = new FileReader();
			reader.onload = function(){
				resolve(String(reader.result || ""))
			};
			reader.onerror = function(){
				reject(new Error("File read error"))
			};
			reader.readAsDataURL(file)
		})
	};

	const gmRequest = function(options){
		return new Promise((resolve,reject) => {
			GM_xmlhttpRequest(Object.assign({},options,{
				onload: function(res){
					resolve(res)
				},
				onerror: function(err){
					reject(err || new Error("Network error"))
				}
			}))
		})
	};

	const uploadToCatbox = async function(file,cfg){
		const form = new FormData();
		form.append("reqtype","fileupload");
		form.append("fileToUpload",file);
		if(cfg.catboxUserhash){
			form.append("userhash",cfg.catboxUserhash)
		}
		if(typeof GM_xmlhttpRequest === "function"){
			const res = await gmRequest({
				method: "POST",
				url: "https://catbox.moe/user/api.php",
				data: form
			});
			if(res.status < 200 || res.status >= 300){
				throw new Error("Catbox HTTP " + res.status)
			}
			const url = String(res.responseText || "").trim();
			if(!/^https?:\/\//.test(url)){
				throw new Error(url || "Invalid Catbox response")
			}
			return url
		}
		const res = await fetch("https://catbox.moe/user/api.php",{method: "POST", body: form});
		if(!res.ok){
			throw new Error("Catbox HTTP " + res.status)
		}
		const text = (await res.text()).trim();
		if(!/^https?:\/\//.test(text)){
			throw new Error(text || "Invalid Catbox response")
		}
		return text
	};

	const uploadToImgbb = async function(file,cfg){
		if(!cfg.imgbbApiKey){
			throw new Error(translate("$vv_imgbbMissingKey"))
		}
		const dataUrl = await fileToBase64(file);
		const base64 = dataUrl.split("base64,")[1] || "";
		const body = "image=" + encodeURIComponent(base64) + "&name=" + encodeURIComponent((file.name || "image").split(".")[0]);
		const endpoint = "https://api.imgbb.com/1/upload?key=" + encodeURIComponent(cfg.imgbbApiKey);
		const headers = {
			"Accept": "application/json",
			"Content-Type": "application/x-www-form-urlencoded"
		};
		if(typeof GM_xmlhttpRequest === "function"){
			const res = await gmRequest({
				method: "POST",
				url: endpoint,
				headers,
				data: body
			});
			const parsed = parseJsonSafe(res.responseText);
			if(parsed && parsed.data && parsed.data.url){
				return parsed.data.url
			}
			throw new Error((parsed && parsed.error && parsed.error.message) || ("ImgBB HTTP " + res.status))
		}
		const res = await fetch(endpoint,{method: "POST", headers, body});
		const parsed = parseJsonSafe(await res.text());
		if(parsed && parsed.data && parsed.data.url){
			return parsed.data.url
		}
		throw new Error((parsed && parsed.error && parsed.error.message) || ("ImgBB HTTP " + res.status))
	};

	const uploadToImgur = async function(file,cfg){
		if(!cfg.imgurClientId){
			throw new Error(translate("$vv_imgurMissingClient"))
		}
		const form = new FormData();
		form.append("image",file);
		const headers = {
			"Authorization": "Client-ID " + cfg.imgurClientId
		};
		if(typeof GM_xmlhttpRequest === "function"){
			const res = await gmRequest({
				method: "POST",
				url: "https://api.imgur.com/3/image",
				headers,
				data: form
			});
			const parsed = parseJsonSafe(res.responseText);
			if(parsed && parsed.data && parsed.data.link){
				return parsed.data.link
			}
			throw new Error((parsed && parsed.data && parsed.data.error) || ("Imgur HTTP " + res.status))
		}
		const res = await fetch("https://api.imgur.com/3/image",{method: "POST", headers, body: form});
		const parsed = parseJsonSafe(await res.text());
		if(parsed && parsed.data && parsed.data.link){
			return parsed.data.link
		}
		throw new Error((parsed && parsed.data && parsed.data.error) || ("Imgur HTTP " + res.status))
	};

	const uploadImageFile = async function(file){
		const cfg = getHostConfig();
		vvShared.toast.info(translate("$vv_uploadingImage",cfg.selectedHost));
		try{
			let url = null;
			if(cfg.selectedHost === "imgbb"){
				url = await uploadToImgbb(file,cfg)
			}
			else if(cfg.selectedHost === "imgur"){
				url = await uploadToImgur(file,cfg)
			}
			else{
				url = await uploadToCatbox(file,cfg)
			}
			vvShared.toast.success(translate("$vv_uploadSuccess",cfg.selectedHost));
			return url
		}
		catch(err){
			vvShared.toast.error((err && err.message) || translate("$vv_uploadFailed"));
			return null
		}
	};

	const uploadAndInsertFiles = async function(target,files){
		if(!target || !files || !files.length){
			return
		}
		const urls = await Promise.all(files.map(uploadImageFile));
		const isSingleLineInput = target.tagName === "INPUT";
		const md = urls.filter(Boolean).map(url => isSingleLineInput ? url : formatImageMarkdown(url)).join("\n\n");
		if(md){
			insertTextAtCursor(target,md)
		}
	};

	const openImageHostConfigModal = function(){
		const box = createDisplayBox("min-width:400px;max-width:560px;",translate("$vv_imageHostConfigTitle"));
		const cfg = getHostConfig();

		const makeField = function(labelText,inputType,value,onChange){
			const p = create("p","hohVvHostRow",false,box);
			create("label","hohVvHostLabel",labelText,p);
			const inp = create("input","hohNativeInput",false,p);
			inp.type = inputType;
			inp.value = value || "";
			inp.onchange = function(){
				onChange(inp.value)
			};
			return inp
		};

		const hostRow = create("p","hohVvHostRow",false,box);
		create("label","hohVvHostLabel",translate("$vv_imageHostSelect"),hostRow);
		const hostSel = create("select","hohNativeInput",false,hostRow);
		["catbox","imgbb","imgur"].forEach(h => {
			const opt = create("option",false,h,hostSel);
			opt.value = h
		});
		hostSel.value = cfg.selectedHost;
		hostSel.onchange = function(){
			setHostConfig({selectedHost: hostSel.value})
		};

		makeField(translate("$vv_catboxUserhash"),"password",cfg.catboxUserhash,v => setHostConfig({catboxUserhash: v.trim()}));
		makeField(translate("$vv_imgbbApiKey"),"password",cfg.imgbbApiKey,v => setHostConfig({imgbbApiKey: v.trim()}));
		makeField(translate("$vv_imgurClientId"),"password",cfg.imgurClientId,v => setHostConfig({imgurClientId: v.trim()}));
		makeField(translate("$vv_imageWidthLabel"),"text",cfg.imageWidth,v => {
			setHostConfig({imageWidth: v.trim()});
			syncTaskbarWidthDisplays()
		});

		const pctRow = create("p","hohVvHostRow",false,box);
		const pctCb = createCheckbox(pctRow,false,cfg.usePercentage);
		create("span",false," " + translate("$vv_usePercentageLabel"),pctRow);
		pctCb.onchange = function(){
			setHostConfig({usePercentage: pctCb.checked});
			syncTaskbarWidthDisplays()
		};

		const linkRow = create("p","hohVvHostRow",false,box);
		const linkCb = createCheckbox(linkRow,false,cfg.wrapWithLink);
		create("span",false," " + translate("$vv_wrapLinkLabel"),linkRow);
		linkCb.onchange = function(){
			setHostConfig({wrapWithLink: linkCb.checked})
		};

		create("p",false,translate("$vv_catboxHint"),box,"font-size:1.2rem;color:rgb(var(--color-text-lighter));")
	};

	const isTextEntryTarget = function(el){
		if(!el || el.classList.contains("ace_text-input")){
			return false
		}
		if(el.tagName === "TEXTAREA"){
			return true
		}
		if(el.tagName !== "INPUT"){
			return false
		}
		const type = String(el.getAttribute("type") || "text").toLowerCase();
		return ["text","search","url","email","tel"].includes(type)
	};

	const bindPasteAndDrop = function(){
		document.querySelectorAll("textarea, input").forEach(ta => {
			if(!isTextEntryTarget(ta) || ta.dataset.hohUploadBound){
				return
			}
			if(ta.closest(".hohDisplayBox, .hohMarkdownTaskbar, .hohGifKeyboardPanel, .hohShortcutsList")){
				return
			}
			ta.dataset.hohUploadBound = "true";
			ta.addEventListener("paste",async event => {
				if(!event.clipboardData){
					return
				}
				if(useScripts.vvClipboardUpload && event.clipboardData.items){
					const files = Array.from(event.clipboardData.items)
						.map(item => item.getAsFile ? item.getAsFile() : null)
						.filter(file => file && file.type && file.type.indexOf("image/") === 0);
					if(files.length){
						event.preventDefault();
						await uploadAndInsertFiles(ta,files);
						return
					}
				}
				if(ta.tagName === "INPUT"){
					return
				}
				const wrapped = wrapPastedImageLinks(event.clipboardData.getData("text/plain"));
				if(wrapped){
					event.preventDefault();
					insertTextAtCursor(ta,wrapped)
				}
			});
			ta.addEventListener("dragover",event => {
				if(useScripts.vvClipboardUpload && event.dataTransfer && Array.from(event.dataTransfer.types || []).includes("Files")){
					event.preventDefault();
					ta.classList.add("hohDragTarget")
				}
			});
			ta.addEventListener("dragleave",() => {
				ta.classList.remove("hohDragTarget")
			});
			ta.addEventListener("drop",async event => {
				ta.classList.remove("hohDragTarget");
				if(!useScripts.vvClipboardUpload || !event.dataTransfer || !event.dataTransfer.files){
					return
				}
				const images = Array.from(event.dataTransfer.files).filter(f => f && f.type && f.type.indexOf("image/") === 0);
				if(!images.length){
					return
				}
				event.preventDefault();
				await uploadAndInsertFiles(ta,images)
			})
		})
	};

	// --- GIF Keyboard & Like Buttons ---
	const loadGifState = function(){
		const stored = loadJson(GIF_STORAGE_KEY,null);
		if(stored){
			return {
				gifs: Array.isArray(stored.gifs) ? stored.gifs : [],
				images: Array.isArray(stored.images) ? stored.images : [],
				size: stored.size || 260
			}
		}
		const legacy = loadJson(LEGACY_GIF_KEY,null) || loadJson(LEGACY_GIF_KEY_ALT,null);
		if(legacy){
			const migrated = {
				gifs: Array.isArray(legacy.gifs) ? legacy.gifs : [],
				images: Array.isArray(legacy.images) ? legacy.images : [],
				size: legacy.gifSize || legacy.size || 260
			};
			saveJson(GIF_STORAGE_KEY,migrated);
			return migrated
		}
		return {gifs: [], images: [], size: 260}
	};

	let gifState = loadGifState();

	const saveGifState = function(){
		saveJson(GIF_STORAGE_KEY,gifState)
	};

	const isGifUrl = function(url){
		return /\.gif(\?.*)?$/i.test(String(url || ""))
	};

	const isMediaSaved = function(url){
		return gifState.gifs.includes(url) || gifState.images.includes(url)
	};

	const toggleSavedMedia = function(url){
		if(!url){
			return false
		}
		const bucket = isGifUrl(url) ? "gifs" : "images";
		const idx = gifState[bucket].indexOf(url);
		if(idx !== -1){
			gifState[bucket].splice(idx,1);
			saveGifState();
			vvShared.toast.info(translate("$vv_gifRemoved"));
			return false
		}
		gifState[bucket].unshift(url);
		saveGifState();
		vvShared.toast.success(translate("$vv_gifSaved"));
		return true
	};

	const refreshAllGifKeyboards = function(){
		document.querySelectorAll(".hohGifKeyboardPanel").forEach(panel => {
			if(typeof panel._hohRender === "function"){
				panel._hohRender()
			}
		})
	};

	const refreshAllLikeButtons = function(){
		document.querySelectorAll(".hohGifLikeBtn").forEach(btn => {
			const url = btn.dataset.url;
			if(url){
				btn.classList.toggle("is-saved",isMediaSaved(url))
			}
		})
	};

	const createGifKeyboardPanel = function(textarea){
		const panel = create("div","hohGifKeyboardPanel");
		panel.style.display = "none";
		let activeTab = "gifs";
		let filterQuery = "";

		const topBar = create("div","hohGifTopBar",false,panel);
		const gifsTabBtn = create("button",["button","hohButton","hohGifTabBtn","active"],translate("$vv_gifsTab"),topBar);
		gifsTabBtn.type = "button";
		const imgsTabBtn = create("button",["button","hohButton","hohGifTabBtn"],translate("$vv_imagesTab"),topBar);
		imgsTabBtn.type = "button";

		const filterInput = create("input","hohGifSearch",false,topBar);
		filterInput.type = "search";
		filterInput.placeholder = translate("$vv_gifFilterPlaceholder");

		const sizeLabel = create("span","hohGifSizeLabel",translate("$vv_gifSizeLabel",gifState.size),topBar);
		const sizeRange = create("input","hohGifSizeRange",false,topBar);
		sizeRange.type = "range";
		sizeRange.min = "80";
		sizeRange.max = "600";
		sizeRange.step = "10";
		sizeRange.value = String(gifState.size);

		const addBar = create("div","hohGifAddBar",false,panel);
		const addUrlInput = create("input","hohGifAddInput",false,addBar);
		addUrlInput.type = "url";
		addUrlInput.placeholder = translate("$vv_gifAddPlaceholder");
		const addUrlBtn = create("button",["button","hohButton","hohGifAddBtn"],translate("$button_add"),addBar);
		addUrlBtn.type = "button";

		const grid = create("div","hohGifGrid",false,panel);

		const render = function(){
			gifsTabBtn.classList.toggle("active",activeTab === "gifs");
			imgsTabBtn.classList.toggle("active",activeTab === "images");
			sizeLabel.textContent = translate("$vv_gifSizeLabel",gifState.size);

			const list = (activeTab === "gifs" ? gifState.gifs : gifState.images)
				.filter(u => !filterQuery || u.toLowerCase().includes(filterQuery));

			grid.textContent = "";
			if(!list.length){
				create("div","hohGifEmpty",translate("$vv_gifEmpty"),grid);
				return
			}
			list.forEach(url => {
				const item = create("div","hohGifItem",false,grid);
				const img = create("img","hohGifThumb",false,item);
				img.src = url;
				img.loading = "lazy";
				img.onclick = function(){
					insertTextAtCursor(textarea,"img" + gifState.size + "(" + url + ") ")
				};
				const del = create("button","hohGifDelBtn",svgAssets.cross,item);
				del.type = "button";
				del.title = translate("$button_delete");
				del.onclick = function(ev){
					ev.stopPropagation();
					toggleSavedMedia(url);
					refreshAllLikeButtons();
					refreshAllGifKeyboards()
				}
			})
		};

		panel._hohRender = render;

		gifsTabBtn.onclick = function(){
			activeTab = "gifs";
			render()
		};
		imgsTabBtn.onclick = function(){
			activeTab = "images";
			render()
		};
		filterInput.oninput = function(){
			filterQuery = filterInput.value.trim().toLowerCase();
			render()
		};
		sizeRange.oninput = function(){
			gifState.size = parseInt(sizeRange.value,10) || 260;
			saveGifState();
			sizeLabel.textContent = translate("$vv_gifSizeLabel",gifState.size)
		};
		addUrlBtn.onclick = function(){
			const url = addUrlInput.value.trim();
			if(!/^https?:\/\//.test(url)){
				return
			}
			const bucket = activeTab;
			if(!gifState[bucket].includes(url)){
				gifState[bucket].unshift(url);
				saveGifState()
			}
			addUrlInput.value = "";
			render();
			refreshAllLikeButtons()
		};

		render();
		return panel
	};

	const processGifKeyboards = function(){
		if(!useScripts.vvGifKeyboard){
			return
		}
		document.querySelectorAll(".markdown-editor").forEach(editor => {
			if(editor.querySelector(".hohGifKeyboardBtn")){
				return
			}
			const parent = editor.parentNode;
			const textarea = parent ? parent.querySelector("textarea") : null;
			if(!textarea){
				return
			}
			const gifBtn = create("div","hohGifKeyboardBtn","GIF",editor);
			gifBtn.title = translate("$vv_gifKeyboardTooltip");
			const panel = createGifKeyboardPanel(textarea);
			parent.insertBefore(panel,parent.querySelector(".input") || textarea.parentNode);

			gifBtn.onclick = function(){
				const visible = panel.style.display !== "none";
				panel.style.display = visible ? "none" : "";
				gifBtn.classList.toggle("active",!visible);
				if(!visible && typeof panel._hohRender === "function"){
					panel._hohRender()
				}
			}
		})
	};

	const processGifLikeButtons = function(){
		if(!useScripts.vvGifKeyboard || !useScripts.vvGifLikeButtons){
			return
		}
		document.querySelectorAll(".activity-markdown .markdown img:not([data-hoh-gif-like]), .reply-markdown .markdown img:not([data-hoh-gif-like])").forEach(img => {
			const src = img.getAttribute("src") || "";
			if(!/^https?:\/\//.test(src)){
				return
			}
			if(img.closest(".hohGifLikeWrap") || img.closest("a")){
				img.dataset.hohGifLike = "skip";
				return
			}
			img.dataset.hohGifLike = "true";
			const wrap = create("span","hohGifLikeWrap");
			const widthAttr = img.getAttribute("width");
			if(widthAttr){
				wrap.style.maxWidth = /%$/.test(widthAttr) ? widthAttr : (widthAttr + "px")
			}
			img.parentNode.insertBefore(wrap,img);
			wrap.appendChild(img);

			const likeBtn = create("button","hohGifLikeBtn",svgAssets.like,wrap);
			likeBtn.type = "button";
			likeBtn.dataset.url = src;
			likeBtn.title = translate("$vv_gifLikeTooltip");
			likeBtn.classList.toggle("is-saved",isMediaSaved(src));
			likeBtn.onclick = function(ev){
				ev.preventDefault();
				ev.stopPropagation();
				toggleSavedMedia(src);
				refreshAllLikeButtons();
				refreshAllGifKeyboards()
			}
		})
	};

	// --- Markdown Shortcuts ---
	const YOUTUBE_REGEX = /^(https?:\/\/)?(www\.)?(youtube\.com\/(watch\?v=|embed\/|v\/|.+\?v=)|youtu\.be\/)/i;
	const WEBM_REGEX = /^(https?:\/\/.*\.(?:webm|mp4))/i;

	const DEFAULT_HOTKEYS = [
		{id: "bold", label: "$vv_shortcutBold", combo: "ctrl+b", type: "wrap", chars: "__", specialRemove: "___"},
		{id: "italic", label: "$vv_shortcutItalic", combo: "ctrl+i", type: "wrap", chars: "_", specialRemove: "___"},
		{id: "strike", label: "$vv_shortcutStrike", combo: "alt+shift+5", type: "wrap", chars: "~~", specialRemove: "~~~~~"},
		{id: "spoiler", label: "$vv_shortcutSpoiler", combo: "alt+s", type: "wrap", chars: ["~!", "!~"]},
		{id: "center", label: "$vv_shortcutCenter", combo: "alt+shift+c", type: "wrap", chars: "~~~", specialRemove: "~~~~~"},
		{id: "code", label: "$vv_shortcutCode", combo: "ctrl+shift+c", type: "wrap", chars: "`"},
		{id: "codeBlock", label: "$vv_shortcutCodeBlock", combo: "ctrl+alt+shift+c", type: "wrap", chars: ["<pre>", "</pre>"]},
		{id: "quote", label: "$vv_shortcutQuote", combo: "alt+q", type: "lineStart", chars: ">"},
		{id: "header", label: "$vv_shortcutHeader", combo: "alt+h", type: "lineStart", chars: "#", maxInstances: 5},
		{id: "unorderedList", label: "$vv_shortcutUnorderedList", combo: "alt+b", type: "everyLineStart", chars: "-"},
		{id: "orderedList", label: "$vv_shortcutOrderedList", combo: "alt+l", type: "everyLineStart", chars: "1."},
		{id: "youtube", label: "$vv_shortcutYoutube", combo: "alt+y", type: "video", chars: ["youtube(", ")"], regex: YOUTUBE_REGEX},
		{id: "webm", label: "$vv_shortcutWebm", combo: "alt+w", type: "video", chars: ["webm(", ")"], regex: WEBM_REGEX},
		{id: "link", label: "$vv_shortcutLink", combo: "ctrl+k", type: "link"},
		{id: "image", label: "$vv_shortcutImage", combo: "alt+i", type: "image"}
	];

	const MODIFIER_ORDER = ["ctrl","alt","shift","meta"];

	const normalizeCombo = function(combo){
		if(!combo){
			return ""
		}
		const parts = String(combo).toLowerCase().split("+").filter(Boolean);
		const modifiers = [];
		const keys = [];
		parts.forEach(part => {
			if(MODIFIER_ORDER.includes(part)){
				modifiers.push(part)
			}
			else{
				keys.push(part)
			}
		});
		modifiers.sort((a,b) => MODIFIER_ORDER.indexOf(a) - MODIFIER_ORDER.indexOf(b));
		return modifiers.concat(keys).join("+")
	};

	const getHotkeys = function(){
		const custom = loadJson(HOTKEYS_KEY,{});
		return DEFAULT_HOTKEYS.map(item => Object.assign({},item,{
			combo: normalizeCombo(custom[item.id] || item.combo)
		}))
	};

	const eventToCombo = function(ev){
		const parts = [];
		if(ev.ctrlKey || ev.metaKey){
			parts.push("ctrl")
		}
		if(ev.altKey){
			parts.push("alt")
		}
		if(ev.shiftKey){
			parts.push("shift")
		}
		let key = String(ev.key || "").toLowerCase();
		const digitMatch = String(ev.code || "").match(/^Digit(\d)$/);
		if(digitMatch){
			key = digitMatch[1]
		}
		if(key && key !== "control" && key !== "shift" && key !== "alt" && key !== "meta"){
			parts.push(key)
		}
		return normalizeCombo(parts.join("+"))
	};

	const wrapSelection = function(ta,characters,specialRemove,isCancellable){
		const start = ta.selectionStart || 0;
		const end = ta.selectionEnd || 0;
		const startCharacters = Array.isArray(characters) ? characters[0] : characters;
		const endCharacters = Array.isArray(characters) ? characters[1] : characters;
		let before = ta.value.slice(0,start);
		const selected = ta.value.slice(start,end);
		let after = ta.value.slice(end);

		const isWrapped = before.endsWith(startCharacters) && after.startsWith(endCharacters);
		const isSpecialWrapped = specialRemove && (before.endsWith(specialRemove) || after.startsWith(specialRemove));
		if(isCancellable && (isWrapped || isSpecialWrapped)){
			before = before.slice(0,before.length - startCharacters.length);
			after = after.slice(endCharacters.length);
			ta.value = before + selected + after;
			ta.selectionStart = Math.max(0,start - startCharacters.length);
			ta.selectionEnd = Math.max(0,end - startCharacters.length);
			return
		}
		ta.value = before + startCharacters + selected + endCharacters + after;
		ta.selectionStart = start + startCharacters.length;
		ta.selectionEnd = end + startCharacters.length
	};

	const lineStart = function(ta,characters,maxInstances){
		const limit = maxInstances || 1;
		const start = ta.selectionStart || 0;
		const end = ta.selectionEnd || 0;
		const lineStartPos = ta.value.slice(0,start).lastIndexOf("\n") + 1;
		const line = ta.value.slice(lineStartPos);
		const startsWith = line.slice(0,characters.length) === characters;

		if(limit === 1 && startsWith){
			let removeLength = characters.length;
			if(line.charAt(removeLength) === " "){
				removeLength++
			}
			ta.value = ta.value.slice(0,lineStartPos) + line.slice(removeLength);
			ta.selectionStart = Math.max(0,start - removeLength);
			ta.selectionEnd = Math.max(0,end - removeLength);
			return
		}

		let count = 0;
		while(line.charAt(count) === characters.charAt(0) && count < limit){
			count++
		}
		if(count >= limit){
			return
		}
		const prefix = characters + (startsWith ? "" : " ");
		ta.value = ta.value.slice(0,lineStartPos) + prefix + line;
		ta.selectionStart = start + prefix.length;
		ta.selectionEnd = end + prefix.length
	};

	const insertAtEveryLine = function(ta,characters){
		const start = ta.selectionStart || 0;
		const end = ta.selectionEnd || 0;
		const firstLineStart = ta.value.slice(0,start).lastIndexOf("\n") + 1;
		const before = ta.value.slice(0,firstLineStart);
		const selection = ta.value.slice(firstLineStart,end);
		const after = ta.value.slice(end);
		const lines = (selection || "").split("\n");
		const isRemoving = selection.startsWith(characters);
		let firstLineDelta = 0;
		let difference = 0;
		const transformed = lines.map((line,index) => {
			if(isRemoving && line.startsWith(characters)){
				let removeLength = characters.length;
				if(line.charAt(removeLength) === " "){
					removeLength++
				}
				if(index === 0){
					firstLineDelta = -removeLength
				}
				difference -= removeLength;
				return line.slice(removeLength)
			}
			if(!isRemoving){
				const prefix = characters + " ";
				if(index === 0){
					firstLineDelta = prefix.length
				}
				difference += prefix.length;
				return prefix + line
			}
			return line
		});
		ta.value = before + transformed.join("\n") + after;
		ta.selectionStart = Math.max(firstLineStart,start + firstLineDelta);
		ta.selectionEnd = Math.max(ta.selectionStart,end + difference)
	};

	const wrapVideoLink = function(ta,characters,regex){
		const start = ta.selectionStart || 0;
		const end = ta.selectionEnd || 0;
		const selected = ta.value.slice(start,end);
		if(!selected || !regex.test(selected)){
			return
		}
		const open = characters[0];
		const close = characters[1];
		ta.value = ta.value.slice(0,start) + open + selected + close + ta.value.slice(end);
		ta.selectionStart = start + open.length;
		ta.selectionEnd = end + open.length
	};

	const wrapLink = function(ta){
		const start = ta.selectionStart || 0;
		const end = ta.selectionEnd || 0;
		const selected = ta.value.slice(start,end);
		if(/^https?:\/\/\S+$/i.test(selected.trim())){
			ta.value = ta.value.slice(0,start) + "[](" + selected.trim() + ")" + ta.value.slice(end);
			ta.selectionStart = start + 1;
			ta.selectionEnd = start + 1
		}
		else if(selected){
			ta.value = ta.value.slice(0,start) + "[" + selected + "]()" + ta.value.slice(end);
			ta.selectionStart = start + selected.length + 3;
			ta.selectionEnd = ta.selectionStart
		}
		else{
			ta.value = ta.value.slice(0,start) + "[]()" + ta.value.slice(end);
			ta.selectionStart = start + 1;
			ta.selectionEnd = start + 1
		}
	};

	const getPasteImageWidth = function(){
		const cfg = getHostConfig();
		const width = parseInt(cfg.imageWidth,10) || 420;
		return cfg.usePercentage ? Math.min(width,100) + "%" : String(width)
	};

	const wrapImage = function(ta){
		const start = ta.selectionStart || 0;
		const end = ta.selectionEnd || 0;
		const selected = ta.value.slice(start,end);
		const open = "img" + getPasteImageWidth() + "(";
		ta.value = ta.value.slice(0,start) + open + selected + ")" + ta.value.slice(end);
		ta.selectionStart = start + open.length;
		ta.selectionEnd = start + open.length + selected.length
	};

	const applyMarkdownShortcut = function(ta,mapping){
		switch(mapping.type){
			case "wrap":
				wrapSelection(ta,mapping.chars,mapping.specialRemove,true);
				break;
			case "lineStart":
				lineStart(ta,mapping.chars,mapping.maxInstances);
				break;
			case "everyLineStart":
				insertAtEveryLine(ta,mapping.chars);
				break;
			case "video":
				wrapVideoLink(ta,mapping.chars,mapping.regex);
				break;
			case "link":
				wrapLink(ta);
				break;
			case "image":
				wrapImage(ta);
				break;
			default:
				return
		}
		ta.dispatchEvent(new Event("input",{bubbles: true}))
	};

	const openShortcutsModal = function(){
		const box = createDisplayBox("min-width:380px;max-width:520px;",translate("$vv_shortcutsTitle"));
		let custom = loadJson(HOTKEYS_KEY,{});
		const list = create("div","hohShortcutsList",false,box);

		const render = function(){
			list.textContent = "";
			getHotkeys().forEach(hk => {
				const row = create("div","hohShortcutRow",false,list);
				create("span","hohShortcutLabel",translate(hk.label),row);
				const inp = create("input","hohShortcutInput",false,row);
				inp.type = "text";
				inp.readOnly = true;
				inp.value = hk.combo;
				inp.title = translate("$vv_shortcutRecordHint");
				inp.onkeydown = function(ev){
					ev.preventDefault();
					const combo = eventToCombo(ev);
					if(combo && combo.indexOf("+") !== -1){
						custom[hk.id] = combo;
						saveJson(HOTKEYS_KEY,custom);
						inp.value = combo
					}
				}
			})
		};

		render();
		const resetBtn = create("button",["button","hohButton"],translate("$button_reset"),box);
		resetBtn.type = "button";
		resetBtn.onclick = function(){
			custom = {};
			saveJson(HOTKEYS_KEY,custom);
			render()
		}
	};

	const bindShortcuts = function(){
		if(!useScripts.vvMarkdownShortcuts){
			return
		}
		if(!document.body.dataset.hohShortcutsBound){
			document.body.dataset.hohShortcutsBound = "true";
			document.addEventListener("keydown",event => {
				if(!useScripts.vvMarkdownShortcuts || event.isComposing || event.repeat){
					return
				}
				const target = event.target;
				if(!target || target.tagName !== "TEXTAREA" || target.classList.contains("ace_text-input")){
					return
				}
				const combo = eventToCombo(event);
				if(!combo){
					return
				}
				const mapping = getHotkeys().find(hk => hk.combo === combo);
				if(!mapping){
					return
				}
				event.preventDefault();
				applyMarkdownShortcut(target,mapping)
			})
		}
		document.querySelectorAll(".markdown-editor").forEach(editor => {
			if(editor.querySelector(".hohShortcutBtn")){
				return
			}
			const btn = create("div","hohShortcutBtn","⌘",editor);
			btn.title = translate("$vv_shortcutsTitle");
			btn.onclick = openShortcutsModal
		})
	};

	// --- Markdown Taskbar (Drafts, Char Count, Image Host Controls) ---
	const openDraftsModal = function(textarea){
		const box = createDisplayBox("min-width:420px;max-width:600px;",translate("$vv_draftsTitle"));
		let drafts = loadJson(DRAFTS_KEY,[]);
		if(!Array.isArray(drafts)){
			drafts = []
		}

		const saveRow = create("div","hohDraftSaveRow",false,box);
		const titleInp = create("input","hohNativeInput",false,saveRow);
		titleInp.type = "text";
		titleInp.placeholder = translate("$vv_draftTitlePlaceholder");
		const saveBtn = create("button",["button","hohButton"],translate("$button_save"),saveRow);
		saveBtn.type = "button";

		const list = create("div","hohDraftsList",false,box);
		const render = function(){
			list.textContent = "";
			if(!drafts.length){
				create("p",false,translate("$vv_draftsEmpty"),list);
				return
			}
			drafts.forEach((d,idx) => {
				const row = create("div","hohDraftRow",false,list);
				const info = create("div","hohDraftInfo",false,row);
				create("strong",false,d.title || ("Draft " + (idx + 1)),info);
				create("div","hohDraftPreview",(d.content || "").slice(0,120),info);

				const loadBtn = create("button",["button","hohButton","hohVvMiniBtn"],translate("$vv_draftLoad"),row);
				loadBtn.type = "button";
				loadBtn.onclick = function(){
					textarea.value = d.content || "";
					textarea.dispatchEvent(new Event("input",{bubbles: true}));
					box.parentNode.remove()
				};

				const delBtn = create("button",["button","hohButton","danger","hohVvMiniBtn"],translate("$button_delete"),row);
				delBtn.type = "button";
				delBtn.onclick = function(){
					drafts.splice(idx,1);
					saveJson(DRAFTS_KEY,drafts);
					render()
				}
			})
		};

		saveBtn.onclick = function(){
			if(!textarea.value.trim()){
				return
			}
			drafts.unshift({
				title: titleInp.value.trim() || vvShared.time.format(new Date()),
				content: textarea.value
			});
			drafts = drafts.slice(0,50);
			saveJson(DRAFTS_KEY,drafts);
			titleInp.value = "";
			render();
			vvShared.toast.success(translate("$vv_draftSaved"))
		};

		render()
	};

	const processTaskbars = function(){
		if(!useScripts.vvMarkdownTaskbar){
			return
		}
		document.querySelectorAll(".activity-edit .input.el-textarea, .markdown-editor + .input.el-textarea").forEach(container => {
			if(container.querySelector(".hohMarkdownTaskbar")){
				return
			}
			const textarea = container.querySelector("textarea");
			if(!textarea){
				return
			}
			const bar = create("div","hohMarkdownTaskbar",false,container);

			if(useScripts.vvClipboardUpload){
				const cfg = getHostConfig();
				const fileInput = create("input",false,false,bar);
				fileInput.type = "file";
				fileInput.accept = "image/*";
				fileInput.multiple = true;
				fileInput.style.display = "none";
				fileInput.onchange = async function(){
					const files = Array.from(fileInput.files || []);
					fileInput.value = "";
					await uploadAndInsertFiles(textarea,files)
				};

				const uploadBtn = create("button",["button","hohButton","hohTaskbarBtn"],translate("$vv_taskbarUpload"),bar);
				uploadBtn.type = "button";
				uploadBtn.onclick = function(){
					fileInput.click()
				};

				const hostSel = create("select","hohTaskbarSelect",false,bar);
				["catbox","imgbb","imgur"].forEach(h => {
					const opt = create("option",false,h,hostSel);
					opt.value = h
				});
				hostSel.value = cfg.selectedHost;
				hostSel.onchange = function(){
					setHostConfig({selectedHost: hostSel.value})
				};

				const gearBtn = create("button",["button","hohButton","hohTaskbarBtn"],"⚙",bar);
				gearBtn.type = "button";
				gearBtn.title = translate("$vv_imageHostConfigTitle");
				gearBtn.onclick = openImageHostConfigModal;

				const linkBtn = create("button",["button","hohButton","hohTaskbarBtn","hohTaskbarToggle"],"",bar);
				linkBtn.type = "button";
				linkBtn.title = translate("$vv_wrapLinkLabel");
				linkBtn.appendChild(svgAssets2.link.cloneNode(true));
				const refreshLinkBtn = function(){
					linkBtn.classList.toggle("active",Boolean(getHostConfig().wrapWithLink))
				};
				refreshLinkBtn();
				linkBtn.onclick = function(){
					setHostConfig({wrapWithLink: !getHostConfig().wrapWithLink});
					refreshLinkBtn()
				};

				const imageBtn = create("button",["button","hohButton","hohTaskbarBtn","hohTaskbarToggle"],"IMG",bar);
				imageBtn.type = "button";
				imageBtn.title = translate("$vvWrapPastedImages_description");
				const refreshImageBtn = function(){
					imageBtn.classList.toggle("active",Boolean(useScripts.vvWrapPastedImages))
				};
				refreshImageBtn();
				imageBtn.onclick = function(){
					useScripts.vvWrapPastedImages = !useScripts.vvWrapPastedImages;
					useScripts.save();
					refreshImageBtn()
				};

				const widthWrap = create("span","hohTaskbarWidth",false,bar);
				const widthRange = create("input","hohTaskbarRange",false,widthWrap);
				widthRange.type = "range";
				widthRange.step = "10";
				widthRange.min = "5";
				const widthValue = create("span","hohTaskbarValue",false,widthWrap);
				widthValue.title = translate("$vv_imageWidthLabel");
				const unitBtn = create("button",["button","hohButton","hohTaskbarBtn","hohTaskbarUnit"],"px",widthWrap);
				unitBtn.type = "button";
				unitBtn.title = translate("$vv_usePercentageLabel");
				const syncWidthControls = function(){
					syncTaskbarWidthDisplays()
				};
				syncWidthControls();
				widthRange.oninput = function(){
					setHostConfig({imageWidth: String(parseInt(widthRange.value,10) || 420)});
					syncTaskbarWidthDisplays()
				};
				unitBtn.onclick = function(){
					const hostCfg = getHostConfig();
					if(hostCfg.usePercentage){
						setHostConfig({usePercentage: false})
					}
					else{
						setHostConfig({
							usePercentage: true,
							imageWidth: String(Math.min(parseInt(hostCfg.imageWidth,10) || 100,100))
						})
					}
					syncWidthControls()
				}
			}

			const draftsBtn = create("button",["button","hohButton","hohTaskbarBtn"],translate("$vv_draftsButton"),bar);
			draftsBtn.type = "button";
			draftsBtn.onclick = function(){
				openDraftsModal(textarea)
			};

			const counter = create("span","hohTaskbarCounter",false,bar);
			const updateCount = function(){
				const val = textarea.value || "";
				const limit = (textarea.closest(".reply-wrap") || textarea.closest(".reply-editor") || textarea.closest(".activity-reply")) ? 8000 : 10000;
				const words = val.trim() ? val.trim().split(/\s+/).length : 0;
				const sentences = (val.match(/[^?!.][?!.]/g) || []).length;
				const paragraphs = (val.match(/([^\r\n]+(\r?\n)?)+(?=(\r?\n){2,}|$)/g) || []).length;
				counter.textContent = val.length + " / " + limit;
				counter.title = "Characters: " + val.length + "\nWords: " + words + "\nSentences: " + sentences + "\nParagraphs: " + paragraphs
			};
			updateCount();
			textarea.addEventListener("input",updateCount)
		})
	};

	const attachHostConfigInSettings = function(attempts){
		if(location.pathname !== "/settings/apps"){
			return
		}
		const hohSettings = document.getElementById("hohSettings");
		if(!hohSettings){
			if(attempts < 30){
				setTimeout(() => attachHostConfigInSettings(attempts + 1),150)
			}
			return
		}
		if(hohSettings.querySelector(".hohVvHostConfigBtn")){
			return
		}
		hohSettings.querySelectorAll(".hohSetting").forEach(row => {
			const input = row.querySelector("input");
			if(input && input.targetSetting === "vvClipboardUpload"){
				const btn = create("button",["button","hohButton","hohVvHostConfigBtn"],translate("$vv_imageHostConfigButton"),row);
				btn.type = "button";
				btn.onclick = openImageHostConfigModal
			}
		})
	};

	const syncEditorToolbarColumns = function(editor){
		if(!editor || !editor.children){
			return
		}
		const columns = editor.children.length;
		const hasExtraControls = editor.classList.contains("hohEditorExtraControls");
		if(columns > 15){
			if(!hasExtraControls){
				editor.classList.add("hohEditorExtraControls")
			}
			if(editor.style.getPropertyValue("--hoh-editor-columns") !== String(columns)){
				editor.style.setProperty("--hoh-editor-columns",String(columns))
			}
		}
		else if(hasExtraControls){
			editor.classList.remove("hohEditorExtraControls");
			editor.style.removeProperty("--hoh-editor-columns")
		}
	};

	const runEditorPasses = function(){
		bindPasteAndDrop();
		processGifKeyboards();
		processGifLikeButtons();
		bindShortcuts();
		processTaskbars();
		document.querySelectorAll(".markdown-editor").forEach(syncEditorToolbarColumns)
	};

	exportModule({
		id: "vvMarkdownTaskbar",
		description: "$vvMarkdownTaskbar_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds","Forum"],
		isNew: true,
		visible: true,
		css: `
.hohMarkdownTaskbar{
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	margin-top: 6px;
	padding: 6px 8px;
	border-radius: 4px;
	background: rgba(var(--color-background), .7);
}
.hohTaskbarBtn{
	margin: 0 6px 0 0 !important;
	padding: 3px 9px !important;
	font-size: 1.2rem !important;
}
.hohMarkdownTaskbar .hohButton:not(.hohTaskbarToggle){
	background: rgb(var(--color-foreground)) !important;
	color: rgb(var(--color-text)) !important;
	border: 1px solid rgba(var(--color-blue), .2);
}
.hohMarkdownTaskbar .hohButton:not(.hohTaskbarToggle):hover{
	background: rgba(var(--color-blue), .12) !important;
	color: rgb(var(--color-blue)) !important;
}
.hohTaskbarSelect{
	background: rgb(var(--color-foreground));
	color: rgb(var(--color-text));
	border: 1px solid rgba(var(--color-blue), .2);
	border-radius: 3px;
	padding: 3px 6px;
	font-size: 1.2rem;
	margin-right: 6px;
}
.hohTaskbarCounter{
	margin-left: auto;
	font-size: 1.1rem;
	color: rgb(var(--color-text-lighter));
}
.hohTaskbarToggle{
	background: rgb(var(--color-foreground)) !important;
	color: rgb(var(--color-text-lighter)) !important;
	border: 1px solid rgba(var(--color-blue), .2);
}
.hohTaskbarToggle.active{
	background: rgba(var(--color-blue), .15) !important;
	color: rgb(var(--color-blue)) !important;
	border-color: rgba(var(--color-blue), .45);
}
.hohTaskbarToggle svg{
	width: 13px;
	height: 13px;
}
.hohTaskbarWidth{
	display: inline-flex;
	align-items: center;
	margin-right: 6px;
}
.hohTaskbarRange{
	width: 70px;
	margin-right: 2px;
	accent-color: rgb(var(--color-text-lighter));
}
.hohTaskbarValue{
	display: inline-flex;
	align-items: center;
	justify-content: center;
	align-self: center;
	min-width: 28px;
	padding: 3px 0;
	border: 1px solid transparent;
	font-size: 1.2rem;
	line-height: normal;
	font-variant-numeric: tabular-nums;
	color: rgb(var(--color-text-lighter));
	margin-right: 2px;
}
.hohDraftRow{
	display: flex;
	align-items: center;
	padding: 6px 8px;
	margin-bottom: 6px;
	border-radius: 4px;
	background: rgba(var(--color-background), .6);
}
.hohDraftInfo{
	flex: 1 1 auto;
	margin-right: 10px;
}
.hohDraftSaveRow{
	display: flex;
	align-items: center;
	margin-bottom: 10px;
}
.hohDraftSaveRow input{
	flex: 1 1 auto;
	margin-right: 8px;
}
.hohDraftPreview{
	font-size: 1.1rem;
	color: rgb(var(--color-text-lighter));
	margin-top: 2px;
}
`
	});

	exportModule({
		id: "vvMarkdownShortcuts",
		description: "$vvMarkdownShortcuts_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds","Forum"],
		isNew: true,
		visible: true,
		css: `
.hohShortcutBtn{
	cursor: pointer;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	padding: 0 6px;
	font-size: 1.2rem;
	font-weight: 700;
	color: rgb(var(--color-text-lighter));
}
.hohShortcutBtn:hover{
	color: rgb(var(--color-blue));
}
.hohShortcutRow{
	display: flex;
	align-items: center;
	padding: 6px 8px;
	margin-bottom: 6px;
	border-radius: 4px;
	background: rgba(var(--color-background), .6);
}
.hohShortcutLabel{
	flex: 1 1 auto;
	margin-right: 10px;
}
.hohShortcutInput{
	width: 130px;
	text-align: center;
	background: rgb(var(--color-foreground));
	color: rgb(var(--color-text));
	border: none;
	border-radius: 3px;
	padding: 4px 6px;
	cursor: pointer;
}
`
	});

	exportModule({
		id: "vvGifKeyboard",
		description: "$vvGifKeyboard_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds","Forum"],
		isNew: true,
		visible: true,
		css: `
.hohGifKeyboardBtn{
	cursor: pointer;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	padding: 0 6px;
	font-size: 1.2rem;
	font-weight: 700;
	color: rgb(var(--color-text-lighter));
}
.hohGifKeyboardBtn:hover,
.hohGifKeyboardBtn.active{
	color: rgb(var(--color-blue));
}
.hohGifKeyboardPanel{
	background: rgb(var(--color-background));
	border-radius: 4px;
	padding: 10px;
	margin-bottom: 8px;
}
.hohGifTopBar,
.hohGifAddBar{
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	margin-bottom: 8px;
}
.hohGifTabBtn{
	margin: 0 6px 4px 0 !important;
	padding: 4px 10px !important;
	font-size: 1.2rem !important;
	background: rgb(var(--color-foreground)) !important;
	color: rgb(var(--color-text-lighter)) !important;
}
.hohGifTabBtn.active{
	background: rgb(var(--color-blue)) !important;
	color: rgb(var(--color-white)) !important;
}
.hohGifSearch,
.hohGifAddInput{
	flex: 1 1 140px;
	background: rgb(var(--color-foreground));
	color: rgb(var(--color-text));
	border: none;
	border-radius: 3px;
	padding: 5px 8px;
	font-size: 1.2rem;
	margin-right: 8px;
}
.hohGifSizeLabel{
	font-size: 1.1rem;
	color: rgb(var(--color-text-lighter));
	margin-right: 6px;
}
.hohGifSizeRange{
	width: 80px;
}
.hohGifAddBtn{
	margin: 0 !important;
	padding: 5px 10px !important;
	font-size: 1.2rem !important;
}
.hohGifGrid{
	display: grid;
	grid-gap: 8px;
	grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
	max-height: 240px;
	overflow-y: auto;
}
.hohGifItem{
	position: relative;
	border-radius: 4px;
	overflow: hidden;
	background: rgb(var(--color-foreground));
	height: 82px;
}
.hohGifThumb{
	width: 100%;
	height: 100%;
	object-fit: cover;
	cursor: pointer;
	display: block;
}
.hohGifDelBtn{
	position: absolute;
	top: 2px;
	right: 2px;
	border: none;
	border-radius: 3px;
	background: rgba(0,0,0,.65);
	color: #fff;
	font-size: 1.1rem;
	cursor: pointer;
	padding: 1px 5px;
	opacity: 0;
}
.hohGifItem:hover .hohGifDelBtn{
	opacity: 1;
}
.hohGifEmpty{
	grid-column: 1 / -1;
	font-size: 1.2rem;
	color: rgb(var(--color-text-lighter));
	padding: 12px;
	text-align: center;
}
.hohGifLikeWrap{
	position: relative;
	display: inline-block;
	max-width: 100%;
}
.hohGifLikeBtn{
	position: absolute;
	top: 6px;
	right: 6px;
	border: none;
	border-radius: 4px;
	background: rgba(15,22,34,.75);
	color: rgba(255,255,255,.8);
	font-size: 1.3rem;
	padding: 2px 6px;
	cursor: pointer;
	opacity: 0;
	transition: opacity .15s ease, color .15s ease;
}
.hohGifLikeWrap:hover .hohGifLikeBtn,
.hohGifLikeBtn.is-saved{
	opacity: 1;
}
.hohGifLikeBtn.is-saved{
	color: rgb(var(--color-red));
}
`
	});

	exportModule({
		id: "vvGifLikeButtons",
		description: "$vvGifLikeButtons_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvWrapPastedImages",
		description: "$vvWrapPastedImages_description",
		isDefault: false,
		importance: 0,
		categories: ["Feeds","Forum"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvClipboardUpload",
		description: "$vvClipboardUpload_description",
		extendedDescription: "$vvClipboardUpload_extendedDescription",
		isDefault: true,
		importance: 0,
		categories: ["Feeds","Forum"],
		isNew: true,
		visible: true,
		css: `
.hohDragTarget{
	outline: 2px dashed rgb(var(--color-blue)) !important;
}
.hohVvHostConfigBtn{
	margin: 0 0 0 10px !important;
	padding: 3px 10px !important;
	font-size: 1.2rem !important;
}
.hohVvHostRow{
	display: flex;
	align-items: center;
	margin-bottom: 10px;
}
.hohVvHostLabel{
	width: 170px;
	flex-shrink: 0;
	font-size: 1.3rem;
}
`,
		urlMatch: function(url){
			return url === "https://anilist.co/settings/apps"
		},
		code: function(){
			attachHostConfigInSettings(0)
		}
	});

	vvShared.registerDomPass(runEditorPasses)
})();
