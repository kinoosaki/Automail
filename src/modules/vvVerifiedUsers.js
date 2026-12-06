;(function(){
	const VERIFIED_KEY = "hohVerifiedUsers";
	const LEGACY_VOID_KEY = "void-verified-users";
	const STYLE_ID = "hohVerifiedUserStyles";

	const loadUsers = function(){
		try{
			const raw = localStorage.getItem(VERIFIED_KEY);
			const parsed = raw ? JSON.parse(raw) : [];
			return Array.isArray(parsed) ? parsed : []
		}
		catch(e){
			return []
		}
	};

	let users = loadUsers();

	const saveUsers = function(){
		try{
			localStorage.setItem(VERIFIED_KEY,JSON.stringify(users))
		}
		catch(e){
			// ignore storage errors
		}
	};

	const findUser = function(username){
		if(!username){
			return null
		}
		const lower = username.toLowerCase();
		return users.find(u => u && u.username && u.username.toLowerCase() === lower) || null
	};

	const sanitizeCssValue = function(val,fallback){
		if(!val || typeof val !== "string"){
			return fallback
		}
		const trimmed = val.trim();
		if(/^[0-9]+(\.[0-9]+)?(px|rem|em)$/.test(trimmed)){
			return trimmed
		}
		return fallback
	};

	const sanitizeCssContentString = function(val){
		return String(val || "✔").replace(/\\/g,"\\\\").replace(/"/g,"\\\"").replace(/\r|\n/g,"")
	};

	const resolveDisplayColor = function(user){
		if(user.colorOverride && /^#[0-9a-f]{3,6}$/i.test(user.colorOverride.trim())){
			return user.colorOverride.trim()
		}
		if(user.color && (user.copyColorFromProfile === true || useScripts.vvCopyProfileColor)){
			return "rgb(" + vvShared.color.normalizeProfileColor(user.color) + ")"
		}
		return "rgb(var(--color-blue))"
	};

	const refreshVerifiedStyles = function(){
		let styleEl = document.getElementById(STYLE_ID);
		if(!styleEl){
			styleEl = document.createElement("style");
			styleEl.id = STYLE_ID;
			styleEl.type = "text/css";
			(document.head || document.documentElement).appendChild(styleEl)
		}
		const rules = [];
		const defaultSign = sanitizeCssContentString(useScripts.vvVerifiedSign || "✔");
		const borderWidth = sanitizeCssValue(useScripts.vvHighlightSize,"5px");

		const hasUserSelector = function(containerSel,uname,suffix){
			return containerSel + ':has(a.name[href*="/user/' + uname + '/" i])' + (suffix || "") + ", " +
				containerSel + ':has(a.name[href$="/user/' + uname + '" i])' + (suffix || "")
		};

		users.forEach(user => {
			if(!user || !user.username || !/^[a-zA-Z0-9_-]+$/.test(user.username)){
				return
			}
			const uname = user.username;
			const color = resolveDisplayColor(user);
			const sign = sanitizeCssContentString(user.sign || defaultSign);

			if(useScripts.vvVerifiedUsernames && (useScripts.vvVerifiedSigns || user.enabledForUsername === true)){
				rules.push(
					'a.name[href*="/user/' + uname + '/" i]::after, ' +
					'a.name[href$="/user/' + uname + '" i]::after{' +
					'content:" ' + sign + '";' +
					'color:' + color + ';' +
					'}'
				)
			}
			if(useScripts.vvHighlightActivity || user.highlightEnabled === true){
				rules.push(
					hasUserSelector(".activity-entry > .wrap",uname,"") + "{" +
					'margin-right:-' + borderWidth + ';' +
					'border-right:' + borderWidth + ' solid ' + color + ';' +
					'border-radius:5px;' +
					'}'
				)
			}
			if(useScripts.vvHighlightReplies || user.highlightEnabledForReplies === true){
				rules.push(
					hasUserSelector(".reply",uname,"") + "{" +
					'margin-right:-' + borderWidth + ';' +
					'border-right:' + borderWidth + ' solid ' + color + ';' +
					'border-radius:5px;' +
					'}'
				)
			}
			if(useScripts.vvColorActivityLinks || user.colorUserActivity === true){
				rules.push(hasUserSelector(".activity-entry > .wrap",uname," a") + "{color:" + color + ";}")
			}
			if(useScripts.vvColorReplyLinks || user.colorUserReplies === true){
				rules.push(hasUserSelector(".reply",uname," a") + "{color:" + color + ";}")
			}
		});

		if(useScripts.vvHighlightActivity){
			rules.push('.activity-entry > .wrap:has(div.small){margin-right:0!important;border-right:0!important;}')
		}

		const nextCss = rules.join("\n");
		if(styleEl.textContent !== nextCss){
			styleEl.textContent = nextCss
		}
	};

	const verifyUsername = async function(rawUsername){
		const trimmed = String(rawUsername || "").trim().replace(/^@/,"");
		if(!trimmed){
			return null
		}
		const existing = findUser(trimmed);
		if(existing){
			return existing
		}
		const res = await anilistAPI(
			"query($name:String!){User(name:$name){id name options{profileColor}}}",
			{
				variables: {name: trimmed},
				cacheKey: "hohIDlookupColor" + trimmed.toLowerCase(),
				duration: 5 * 60 * 1000,
				auth: true
			}
		);
		if(!res || res.errors || !res.data || !res.data.User){
			vvShared.toast.error(translate("$vv_verifyError",trimmed));
			return null
		}
		const apiUser = res.data.User;
		const entry = {
			id: apiUser.id,
			username: apiUser.name,
			color: vvShared.color.normalizeProfileColor(apiUser.options && apiUser.options.profileColor),
			colorOverride: "",
			sign: "",
			copyColorFromProfile: false,
			enabledForUsername: false,
			highlightEnabled: false,
			highlightEnabledForReplies: false,
			colorUserActivity: false,
			colorUserReplies: false
		};
		users.push(entry);
		saveUsers();
		refreshVerifiedStyles();
		vvShared.toast.success(translate("$vv_verifiedAdded",apiUser.name));
		return entry
	};

	const unverifyUsername = function(username){
		const lower = String(username || "").toLowerCase();
		users = users.filter(u => !u || !u.username || u.username.toLowerCase() !== lower);
		saveUsers();
		refreshVerifiedStyles()
	};

	const syncCurrentProfileColor = function(){
		const match = location.pathname.match(/^\/user\/([^/]+)/);
		if(!match){
			return
		}
		const uname = decodeURIComponent(match[1]);
		const entry = findUser(uname);
		if(!entry){
			return
		}
		if(!useScripts.vvCopyProfileColor && entry.copyColorFromProfile !== true){
			return
		}
		const header = document.querySelector(".user .banner-content h1.name");
		if(!header){
			return
		}
		const computedColor = getComputedStyle(header).getPropertyValue("--color-blue").trim();
		const normalizedColor = computedColor ? vvShared.color.normalizeProfileColor(computedColor) : "";
		if(normalizedColor && normalizedColor !== entry.color){
			entry.color = normalizedColor;
			saveUsers();
			refreshVerifiedStyles()
		}
	};

	const getCurrentProfileUsername = function(){
		const match = location.pathname.match(/^\/user\/([^/]+)/);
		return match ? decodeURIComponent(match[1]) : ""
	};

	const injectProfileVerifyDropdown = function(){
		const username = getCurrentProfileUsername();
		if(!username){
			return
		}
		const dropdownList = document.querySelector(".banner-content .dropdown ul");
		if(!dropdownList){
			return
		}
		const existingItem = dropdownList.querySelector(".hohVerifyDropdownItem");
		if(existingItem){
			existingItem.textContent = findUser(username)
				? translate("$vv_unverifyUser")
				: translate("$vv_verifyUser");
			return
		}
		const item = create("li",["el-dropdown-menu__item","hohVerifyDropdownItem"],false,dropdownList);
		const updateLabel = function(targetName){
			const activeName = targetName || getCurrentProfileUsername();
			item.textContent = activeName && findUser(activeName)
				? translate("$vv_unverifyUser")
				: translate("$vv_verifyUser")
		};
		updateLabel(username);
		item.addEventListener("click",async () => {
			const currentUser = getCurrentProfileUsername();
			if(!currentUser){
				return
			}
			if(findUser(currentUser)){
				unverifyUsername(currentUser);
				vvShared.toast.info(translate("$vv_verifiedRemoved",currentUser))
			}
			else{
				await verifyUsername(currentUser)
			}
			updateLabel(currentUser)
		})
	};

	const openManageUsersModal = function(){
		const box = createDisplayBox("min-width:440px;max-width:680px;max-height:75vh;",translate("$vv_manageUsersTitle"));

		const addForm = create("form","hohVvManageForm",false,box);
		const addInput = create("input","hohNativeInput",false,addForm);
		addInput.type = "text";
		addInput.placeholder = translate("$vv_addUsernamePlaceholder");
		const addBtn = create("button",["button","hohButton"],translate("$button_add"),addForm);
		addBtn.type = "submit";

		let legacyRaw = null;
		try{
			legacyRaw = localStorage.getItem(LEGACY_VOID_KEY)
		}
		catch(e){
			legacyRaw = null
		}
		if(legacyRaw){
			const importBtn = create("button",["button","hohButton"],translate("$vv_importVoidUsers"),addForm);
			importBtn.type = "button";
			importBtn.onclick = function(){
				try{
					const legacy = JSON.parse(legacyRaw);
					if(Array.isArray(legacy)){
						let added = 0;
						legacy.forEach(lu => {
							if(lu && lu.username && !findUser(lu.username)){
								users.push({
									id: lu.id || null,
									username: lu.username,
									color: lu.color || vvShared.color.defaultColorRgb.blue,
									colorOverride: lu.colorOverride || "",
									sign: lu.sign || "",
									copyColorFromProfile: lu.copyColorFromProfile !== false,
									enabledForUsername: lu.enabledForUsername === true,
									highlightEnabled: lu.highlightEnabled === true,
									highlightEnabledForReplies: lu.highlightEnabledForReplies === true,
									colorUserActivity: lu.colorUserActivity === true,
									colorUserReplies: lu.colorUserReplies === true
								});
								added++
							}
						});
						saveUsers();
						refreshVerifiedStyles();
						renderRows();
						vvShared.toast.success(translate("$vv_importedCount",added))
					}
				}
				catch(e){
					vvShared.toast.error(translate("$error_JSONparsing"))
				}
			}
		}

		const listWrap = create("div","hohVvUsersList",false,box);

		const renderRows = function(){
			listWrap.textContent = "";
			if(!users.length){
				create("p",false,translate("$vv_noVerifiedUsers"),listWrap);
				return
			}
			users.forEach(user => {
				const row = create("div","hohVvUserRow",false,listWrap);
				const nameLink = create("a","hohVvUserName",user.username,row);
				nameLink.href = "/user/" + encodeURIComponent(user.username);
				nameLink.target = "_blank";

				const signInput = create("input","hohVvSignInput",false,row);
				signInput.type = "text";
				signInput.value = user.sign || "";
				signInput.placeholder = useScripts.vvVerifiedSign || "✔";
				signInput.title = translate("$vv_customSignTooltip");
				signInput.onchange = function(){
					user.sign = signInput.value;
					saveUsers();
					refreshVerifiedStyles()
				};

				const colorInput = create("input","hohVvColorInput",false,row);
				colorInput.type = "color";
				const currentRgb = vvShared.color.normalizeProfileColor(user.color).split(",").map(n => parseInt(n.trim(),10) || 0);
				const fallbackHex = "#" + currentRgb.map(n => n.toString(16).padStart(2,"0")).join("");
				colorInput.value = (user.colorOverride && /^#[0-9a-f]{6}$/i.test(user.colorOverride)) ? user.colorOverride : fallbackHex;
				colorInput.title = translate("$vv_customColorTooltip");
				colorInput.onchange = function(){
					user.colorOverride = colorInput.value;
					saveUsers();
					refreshVerifiedStyles()
				};

				const resetColorBtn = create("button",["button","hohButton","hohVvMiniBtn"],translate("$button_reset"),row);
				resetColorBtn.type = "button";
				resetColorBtn.title = translate("$vv_resetColorTooltip");
				resetColorBtn.onclick = function(){
					user.colorOverride = "";
					saveUsers();
					refreshVerifiedStyles();
					renderRows()
				};

				const removeBtn = create("button",["button","hohButton","danger","hohVvMiniBtn"],translate("$button_delete"),row);
				removeBtn.type = "button";
				removeBtn.onclick = function(){
					unverifyUsername(user.username);
					renderRows()
				};

				const flagRow = create("div","hohVvUserFlags",false,row);
				const addFlag = function(key,label){
					const wrap = create("label","hohVvFlag",false,flagRow);
					const checkbox = create("input","hohVvFlagCheck",false,wrap);
					checkbox.type = "checkbox";
					checkbox.checked = Boolean(user[key]);
					create("span",false,label,wrap);
					checkbox.onchange = function(){
						user[key] = checkbox.checked;
						saveUsers();
						refreshVerifiedStyles()
					}
				};
				addFlag("enabledForUsername",translate("$vv_flagSign"));
				addFlag("copyColorFromProfile",translate("$vv_flagCopyColor"));
				addFlag("highlightEnabled",translate("$vv_flagHighlight"));
				addFlag("highlightEnabledForReplies",translate("$vv_flagReplies"));
				addFlag("colorUserActivity",translate("$vv_flagColorActivity"));
				addFlag("colorUserReplies",translate("$vv_flagColorReplies"))
			})
		};

		addForm.onsubmit = async function(event){
			event.preventDefault();
			const name = addInput.value.trim();
			if(!name){
				return
			}
			addBtn.disabled = true;
			await verifyUsername(name);
			addBtn.disabled = false;
			addInput.value = "";
			renderRows()
		};

		renderRows()
	};

	const attachManageButtonInSettings = function(attempts){
		if(location.pathname !== "/settings/apps"){
			return
		}
		const hohSettings = document.getElementById("hohSettings");
		if(!hohSettings){
			if(attempts < 30){
				setTimeout(() => attachManageButtonInSettings(attempts + 1),150)
			}
			return
		}
		if(hohSettings.querySelector(".hohVvManageBtn")){
			return
		}
		const settingsRows = hohSettings.querySelectorAll(".hohSetting");
		settingsRows.forEach(row => {
			const input = row.querySelector("input");
			if(input && input.targetSetting === "vvVerifiedUsernames"){
				const btn = create("button",["button","hohButton","hohVvManageBtn"],translate("$vv_manageUsersButton"),row);
				btn.type = "button";
				btn.onclick = openManageUsersModal
			}
			if(input && (input.targetSetting === "vvVerifiedSign" || input.targetSetting === "vvVerifiedSigns" || input.targetSetting === "vvHighlightSize" || input.targetSetting === "vvVerifiedUsernames" || input.targetSetting === "vvCopyProfileColor" || input.targetSetting === "vvHighlightActivity" || input.targetSetting === "vvHighlightReplies" || input.targetSetting === "vvColorActivityLinks" || input.targetSetting === "vvColorReplyLinks")){
				input.addEventListener("change",() => {
					setTimeout(refreshVerifiedStyles,0)
				})
			}
		})
	};

	exportModule({
		id: "vvVerifiedUsernames",
		description: "$vvVerifiedUsernames_description",
		extendedDescription: "$vvVerifiedUsernames_extendedDescription",
		isDefault: true,
		importance: 0,
		categories: ["Profiles"],
		isNew: true,
		visible: true,
		urlMatch: function(url){
			return url === "https://anilist.co/settings/apps" || /^https:\/\/anilist\.co\/user\/[^/]+/.test(url)
		},
		code: function(){
			if(location.pathname === "/settings/apps"){
				attachManageButtonInSettings(0)
			}
			if(/^\/user\/[^/]+/.test(location.pathname)){
				setTimeout(syncCurrentProfileColor,400);
				setTimeout(injectProfileVerifyDropdown,400)
			}
		},
		css: `
.hohVvManageBtn{
	margin: 0 0 0 10px !important;
	padding: 3px 10px !important;
	font-size: 1.2rem !important;
}
.hohVvManageForm{
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	margin-bottom: 12px;
}
.hohVvManageForm input{
	margin-right: 8px;
}
.hohVvUsersList{
	max-height: 50vh;
	overflow-y: auto;
}
.hohVvUserRow{
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	padding: 6px 8px;
	margin-bottom: 6px;
	border-radius: 4px;
	background: rgba(var(--color-background), .6);
}
.hohVvUserName{
	flex: 1 1 auto;
	font-weight: 600;
	color: rgb(var(--color-blue));
	margin-right: 8px;
}
.hohVvSignInput{
	width: 48px;
	text-align: center;
	margin-right: 8px;
	background: rgb(var(--color-foreground));
	color: rgb(var(--color-text));
	border: none;
	border-radius: 3px;
	padding: 4px;
}
.hohVvColorInput{
	width: 34px;
	height: 26px;
	border: none;
	background: transparent;
	padding: 0;
	margin-right: 8px;
	cursor: pointer;
}
.hohVvMiniBtn{
	margin: 0 0 0 6px !important;
	padding: 4px 8px !important;
	font-size: 1.2rem !important;
}
.hohVvUserFlags{
	flex: 1 0 100%;
	display: flex;
	flex-wrap: wrap;
	margin-top: 4px;
}
.hohVvFlag{
	display: inline-flex;
	align-items: center;
	margin: 2px 12px 2px 0;
	font-size: 1.1rem;
	color: rgb(var(--color-text-lighter));
	cursor: pointer;
}
.hohVvFlagCheck{
	margin-right: 4px;
}
`
	});

	exportModule({
		id: "vvVerifiedSign",
		description: "$vvVerifiedSign_description",
		type: "text",
		isDefault: "✔",
		importance: 0,
		categories: ["Profiles"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvVerifiedSigns",
		description: "$vvVerifiedSigns_description",
		isDefault: true,
		importance: 0,
		categories: ["Profiles"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvCopyProfileColor",
		description: "$vvCopyProfileColor_description",
		isDefault: true,
		importance: 0,
		categories: ["Profiles"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvHighlightActivity",
		description: "$vvHighlightActivity_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvHighlightReplies",
		description: "$vvHighlightReplies_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvHighlightSize",
		description: "$vvHighlightSize_description",
		type: "text",
		isDefault: "5px",
		importance: 0,
		categories: ["Feeds"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvColorActivityLinks",
		description: "$vvColorActivityLinks_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "vvColorReplyLinks",
		description: "$vvColorReplyLinks_description",
		isDefault: true,
		importance: 0,
		categories: ["Feeds"],
		isNew: true,
		visible: true
	});

	refreshVerifiedStyles();
	vvShared.registerDomPass(() => {
		injectProfileVerifyDropdown();
		syncCurrentProfileColor()
	})
})();
