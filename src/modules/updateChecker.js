;(function(){
	const RELEASES_API = "https://api.github.com/repos/kinoosaki/Automail/releases?per_page=10";
	const CACHE_KEY = "hohUpdateCheckCache";
	const DISMISSED_KEY = "hohUpdateDismissed";
	const LAST_VERSION_KEY = "hohLastSeenVersion";
	const CHECK_INTERVAL_MS = 30 * 60 * 1000;
	const POLL_INTERVAL_MS = 15 * 60 * 1000;
	const ERROR_BACKOFF_MS = 30 * 60 * 1000;

	let inFlightCheck = null;
	let startupScheduled = false;

	const isUserscript = function(){
		return typeof GM_info !== "undefined" || typeof GM_xmlhttpRequest === "function"
	};

	const isSafeGithubUrl = function(targetUrl){
		return typeof targetUrl === "string" && /^https:\/\/github\.com\/kinoosaki\/Automail\//.test(targetUrl)
	};

	const parseVersion = function(raw){
		const cleaned = String(raw || "").trim().replace(/^v/i,"");
		if(!cleaned){
			return {nums: [0], pre: []}
		}
		const dashIndex = cleaned.indexOf("-");
		const mainPart = dashIndex === -1 ? cleaned : cleaned.slice(0,dashIndex);
		const prePart = dashIndex === -1 ? "" : cleaned.slice(dashIndex + 1);
		const nums = mainPart.split(".").map(part => {
			const parsed = parseInt(part,10);
			return isNaN(parsed) ? 0 : parsed
		});
		const pre = prePart
			? prePart.split(".").map(seg => (/^\d+$/.test(seg) ? parseInt(seg,10) : seg.toLowerCase()))
			: [];
		return {nums, pre}
	};

	const compareVersions = function(aRaw,bRaw){
		const a = parseVersion(aRaw);
		const b = parseVersion(bRaw);
		const maxNums = Math.max(a.nums.length,b.nums.length);
		for(let i = 0; i < maxNums; i++){
			const av = a.nums[i] || 0;
			const bv = b.nums[i] || 0;
			if(av > bv){
				return 1
			}
			if(av < bv){
				return -1
			}
		}
		if(a.pre.length === 0 && b.pre.length === 0){
			return 0
		}
		if(a.pre.length === 0){
			return 1
		}
		if(b.pre.length === 0){
			return -1
		}
		const maxPre = Math.max(a.pre.length,b.pre.length);
		for(let j = 0; j < maxPre; j++){
			const ap = a.pre[j];
			const bp = b.pre[j];
			if(ap === undefined){
				return -1
			}
			if(bp === undefined){
				return 1
			}
			if(typeof ap === "number" && typeof bp === "number"){
				if(ap > bp){
					return 1
				}
				if(ap < bp){
					return -1
				}
			}
			else{
				const as = String(ap);
				const bs = String(bp);
				if(as > bs){
					return 1
				}
				if(as < bs){
					return -1
				}
			}
		}
		return 0
	};

	const fetchReleases = function(){
		if(typeof GM_xmlhttpRequest === "function"){
			return new Promise((resolve,reject) => {
				GM_xmlhttpRequest({
					method: "GET",
					anonymous: true,
					url: RELEASES_API,
					headers: {
						"Accept": "application/vnd.github+json"
					},
					onload: function(response){
						if(response.status < 200 || response.status >= 300){
							reject(new Error("HTTP " + response.status));
							return
						}
						try{
							resolve(JSON.parse(response.responseText))
						}
						catch(err){
							reject(err)
						}
					},
					onerror: function(){
						reject(new Error("Network error"))
					}
				})
			})
		}
		return fetch(RELEASES_API, {
			headers: {
				"Accept": "application/vnd.github+json"
			}
		}).then(res => {
			if(!res.ok){
				throw new Error("HTTP " + res.status)
			}
			return res.json()
		})
	};

	const normalizeRelease = function(rel){
		if(!rel || !rel.tag_name){
			return null
		}
		const assets = Array.isArray(rel.assets) ? rel.assets : [];
		const userscriptAsset = assets.find(a => a && a.name === "automail.user.js");
		const firefoxAsset = assets.find(a => a && a.name === "firefox_addon.zip");
		return {
			tagName: rel.tag_name,
			version: rel.tag_name.replace(/^v/i,""),
			name: rel.name || rel.tag_name,
			prerelease: Boolean(rel.prerelease),
			publishedAt: rel.published_at || "",
			body: rel.body || "",
			htmlUrl: isSafeGithubUrl(rel.html_url) ? rel.html_url : scriptInfo.repo + "/releases",
			userscriptUrl: userscriptAsset && isSafeGithubUrl(userscriptAsset.browser_download_url)
				? userscriptAsset.browser_download_url
				: null,
			firefoxUrl: firefoxAsset && isSafeGithubUrl(firefoxAsset.browser_download_url)
				? firefoxAsset.browser_download_url
				: null
		}
	};

	const pickLatestMatchingRelease = function(releases,includePrerelease){
		if(!Array.isArray(releases)){
			return null
		}
		const candidates = releases
			.filter(rel => rel && !rel.draft && (includePrerelease || !rel.prerelease))
			.map(normalizeRelease)
			.filter(Boolean);
		if(!candidates.length){
			return null
		}
		candidates.sort((a,b) => {
			const cmp = compareVersions(b.version,a.version);
			if(cmp !== 0){
				return cmp
			}
			return String(b.publishedAt).localeCompare(String(a.publishedAt))
		});
		return candidates[0]
	};

	const readCache = function(){
		try{
			const raw = localStorage.getItem(CACHE_KEY);
			return raw ? JSON.parse(raw) : null
		}
		catch(e){
			return null
		}
	};

	const writeCache = function(payload){
		try{
			localStorage.setItem(CACHE_KEY,JSON.stringify(payload))
		}
		catch(e){
			// ignore storage errors
		}
	};

	const checkForUpdates = function(forceFresh){
		const includePrerelease = Boolean(useScripts.updateIncludePrerelease);
		if(!forceFresh){
			const cached = readCache();
			if(cached && cached.includePrerelease === includePrerelease){
				const ttl = cached.error ? ERROR_BACKOFF_MS : CHECK_INTERVAL_MS;
				if(NOW() - cached.checkedAt < ttl){
					return Promise.resolve(cached)
				}
			}
		}
		if(inFlightCheck){
			return inFlightCheck
		}
		inFlightCheck = fetchReleases()
			.then(releases => {
				const normalizedList = Array.isArray(releases)
					? releases.filter(rel => rel && !rel.draft).map(normalizeRelease).filter(Boolean)
					: [];
				const currentRelease = normalizedList.find(r => compareVersions(r.version,scriptInfo.version) === 0) || null;
				const latestRelease = pickLatestMatchingRelease(releases,includePrerelease);
				const payload = {
					checkedAt: NOW(),
					includePrerelease,
					latestRelease,
					currentRelease,
					error: false
				};
				writeCache(payload);
				return payload
			})
			.catch(() => {
				const payload = {
					checkedAt: NOW(),
					includePrerelease,
					latestRelease: null,
					currentRelease: null,
					error: true
				};
				writeCache(payload);
				return payload
			})
			.finally(() => {
				inFlightCheck = null
			});
		return inFlightCheck
	};

	const getInstallTarget = function(release){
		if(isUserscript() && release.userscriptUrl){
			return {
				url: release.userscriptUrl,
				label: translate("$update_installUserscript")
			}
		}
		if(!isUserscript() && release.firefoxUrl){
			return {
				url: release.firefoxUrl,
				label: translate("$update_downloadAddon")
			}
		}
		return {
			url: release.htmlUrl,
			label: translate("$update_viewRelease")
		}
	};

	const showReleaseNotesModal = function(release){
		const box = createDisplayBox("min-width:420px;max-width:640px;",release.name || release.tagName);
		if(release.prerelease){
			create("span","hohUpdateBadge",translate("$update_prereleaseBadge"),box);
			create("br",false,false,box)
		}
		const notes = create("pre","hohUpdateNotesBody",release.body || release.htmlUrl,box);
		notes.style.whiteSpace = "pre-wrap";
		notes.style.wordBreak = "break-word";
		notes.style.fontFamily = "inherit";
		const linkRow = create("p",false,false,box);
		const isNewer = compareVersions(release.version,scriptInfo.version) > 0;
		if(isNewer){
			const install = getInstallTarget(release);
			const installLink = create("a",["button","hohButton"],install.label,linkRow);
			installLink.href = install.url;
			installLink.target = "_blank";
			installLink.rel = "noopener noreferrer"
		}
		const releaseLink = create("a",false,translate("$update_viewRelease"),linkRow,(isNewer ? "margin-left:12px;" : "") + "color:rgb(var(--color-blue))");
		releaseLink.href = release.htmlUrl;
		releaseLink.target = "_blank";
		releaseLink.rel = "noopener noreferrer"
	};

	const removeUpdateBanner = function(){
		document.querySelectorAll(".hohUpdateBanner").forEach(el => el.remove())
	};

	const showUpdateBanner = function(release){
		if(!release || !useScripts.updateChecker){
			removeUpdateBanner();
			return
		}
		if(compareVersions(release.version,scriptInfo.version) <= 0){
			removeUpdateBanner();
			return
		}
		if(localStorage.getItem(DISMISSED_KEY) === release.tagName){
			return
		}
		const existingBanner = document.querySelector(".hohUpdateBanner");
		if(existingBanner){
			if(existingBanner.dataset.tag === release.tagName){
				return
			}
			existingBanner.remove()
		}
		const host = document.body || document.documentElement;
		if(!host){
			return
		}
		const banner = create("div","hohUpdateBanner",false,host);
		banner.dataset.tag = release.tagName;
		const header = create("div","hohUpdateBannerHeader",false,banner);
		create("strong","hohUpdateBannerTitle",translate("$update_available",release.tagName),header);
		if(release.prerelease){
			create("span","hohUpdateBadge",translate("$update_prereleaseBadge"),header)
		}
		create("div","hohUpdateBannerSub",translate("$update_currentVersion","v" + scriptInfo.version),banner);
		const actions = create("div","hohUpdateBannerActions",false,banner);
		const install = getInstallTarget(release);
		const installLink = create("a",["button","hohButton","hohUpdatePrimaryBtn"],install.label,actions);
		installLink.href = install.url;
		installLink.target = "_blank";
		installLink.rel = "noopener noreferrer";

		const notesBtn = create("button",["button","hohButton","hohUpdateSecondaryBtn"],translate("$update_releaseNotes"),actions);
		notesBtn.type = "button";
		notesBtn.onclick = function(){
			showReleaseNotesModal(release)
		};

		const dismissBtn = create("button",["button","hohButton","hohUpdateSecondaryBtn"],translate("$update_dismiss"),actions);
		dismissBtn.type = "button";
		dismissBtn.onclick = function(){
			try{
				localStorage.setItem(DISMISSED_KEY,release.tagName)
			}
			catch(e){
				// ignore storage errors
			}
			removeUpdateBanner()
		}
	};

	const attachSettingsControls = function(attempts){
		if(location.pathname !== "/settings/apps"){
			return
		}
		const hohSettings = document.getElementById("hohSettings");
		if(!hohSettings){
			if(attempts < 30){
				setTimeout(() => attachSettingsControls(attempts + 1),150)
			}
			return
		}
		if(hohSettings.querySelector(".hohUpdateSettingsControls")){
			return
		}
		const statValue = hohSettings.querySelector(".hohStatValue");
		if(!statValue || !statValue.parentNode){
			return
		}
		const versionRow = statValue.parentNode;
		const controls = create("span","hohUpdateSettingsControls",false,versionRow);
		const checkBtn = create("button",["button","hohButton","hohUpdateCheckBtn"],translate("$update_checkButton"),controls);
		checkBtn.type = "button";
		const statusSpan = create("span","hohUpdateSettingsStatus",false,controls);

		const openNotesForRelease = function(preferredRelease,triggerBtn){
			if(preferredRelease && compareVersions(preferredRelease.version,scriptInfo.version) === 0){
				showReleaseNotesModal(preferredRelease);
				return
			}
			if(triggerBtn){
				triggerBtn.disabled = true
			}
			fetchReleases()
				.then(releases => {
					const normalizedList = Array.isArray(releases)
						? releases.filter(rel => rel && !rel.draft).map(normalizeRelease).filter(Boolean)
						: [];
					const match = normalizedList.find(r => compareVersions(r.version,scriptInfo.version) === 0)
						|| preferredRelease
						|| pickLatestMatchingRelease(releases,Boolean(useScripts.updateIncludePrerelease));
					if(match){
						showReleaseNotesModal(match)
					}
					else{
						showReleaseNotesModal({
							tagName: "v" + scriptInfo.version,
							name: "Automail v" + scriptInfo.version,
							version: scriptInfo.version,
							prerelease: String(scriptInfo.version).indexOf("-") !== -1,
							body: scriptInfo.repo + "/releases",
							htmlUrl: scriptInfo.repo + "/releases"
						})
					}
				})
				.catch(() => {
					if(preferredRelease){
						showReleaseNotesModal(preferredRelease)
					}
					else{
						showReleaseNotesModal({
							tagName: "v" + scriptInfo.version,
							name: "Automail v" + scriptInfo.version,
							version: scriptInfo.version,
							prerelease: String(scriptInfo.version).indexOf("-") !== -1,
							body: translate("$update_error") + "\n" + scriptInfo.repo + "/releases",
							htmlUrl: scriptInfo.repo + "/releases"
						})
					}
				})
				.finally(() => {
					if(triggerBtn){
						triggerBtn.disabled = false
					}
				})
		};

		const addNotesButton = function(preferredRelease){
			const notesBtn = create("button",["button","hohButton","hohUpdateInlineBtn"],translate("$update_releaseNotes"),statusSpan);
			notesBtn.type = "button";
			notesBtn.onclick = function(){
				openNotesForRelease(preferredRelease,notesBtn)
			}
		};

		const renderSettingsResult = function(result){
			statusSpan.textContent = "";
			if(!result || result.error){
				create("span","hohUpdateErrorText",translate("$update_error"),statusSpan);
				addNotesButton(null);
				return
			}
			const rel = result.latestRelease;
			if(!rel || compareVersions(rel.version,scriptInfo.version) <= 0){
				create("span","hohUpdateUpToDateText",translate("$update_upToDate","v" + scriptInfo.version),statusSpan);
				addNotesButton(result.currentRelease || rel);
				return
			}
			create("span","hohUpdateAvailText",translate("$update_available",rel.tagName),statusSpan);
			if(rel.prerelease){
				create("span","hohUpdateBadge",translate("$update_prereleaseBadge"),statusSpan)
			}
			const install = getInstallTarget(rel);
			const installLink = create("a",["button","hohButton","hohUpdateInlineBtn"],install.label,statusSpan);
			installLink.href = install.url;
			installLink.target = "_blank";
			installLink.rel = "noopener noreferrer";

			const notesBtn = create("button",["button","hohButton","hohUpdateInlineBtn"],translate("$update_releaseNotes"),statusSpan);
			notesBtn.type = "button";
			notesBtn.onclick = function(){
				showReleaseNotesModal(rel)
			}
		};

		const runCheck = function(forceFresh){
			checkBtn.disabled = true;
			statusSpan.textContent = translate("$update_checking");
			checkForUpdates(forceFresh).then(result => {
				checkBtn.disabled = false;
				if(location.pathname === "/settings/apps" && document.body.contains(statusSpan)){
					renderSettingsResult(result)
				}
			})
		};

		checkBtn.onclick = function(){
			runCheck(true)
		};

		// Refresh status if the user toggles the pre-release opt-in setting on this page
		const checkboxes = hohSettings.querySelectorAll('.hohSetting input[type="checkbox"]');
		checkboxes.forEach(cb => {
			if(cb.targetSetting === "updateIncludePrerelease" && !cb.dataset.hohUpdateBound){
				cb.dataset.hohUpdateBound = "true";
				cb.addEventListener("change",() => {
					runCheck(true)
				})
			}
		});

		const cached = readCache();
		if(cached && cached.includePrerelease === Boolean(useScripts.updateIncludePrerelease) && !cached.error){
			renderSettingsResult(cached)
		}
		else if(useScripts.updateChecker){
			runCheck(false)
		}
		else{
			addNotesButton(cached && cached.currentRelease)
		}
	};

	exportModule({
		id: "updateChecker",
		description: "$updateChecker_description",
		extendedDescription: "$updateChecker_extendedDescription",
		isDefault: true,
		importance: 1,
		categories: ["Script"],
		isNew: true,
		visible: true,
		urlMatch: function(url){
			return url === "https://anilist.co/settings/apps"
		},
		code: function(){
			attachSettingsControls(0)
		},
		destructor: function(){
			removeUpdateBanner()
		},
		css: `
.hohUpdateSettingsControls{
	display: inline-flex;
	align-items: center;
	flex-wrap: wrap;
	margin-left: 12px;
}
.hohUpdateCheckBtn,
.hohUpdateInlineBtn{
	margin: 0 8px 0 0 !important;
	padding: 4px 10px !important;
	font-size: 1.2rem !important;
	text-decoration: none !important;
}
.hohUpdateSettingsStatus{
	display: inline-flex;
	align-items: center;
	flex-wrap: wrap;
	font-size: 1.3rem;
}
.hohUpdateUpToDateText{
	color: rgb(var(--color-green));
	margin-right: 8px;
}
.hohUpdateAvailText{
	color: rgb(var(--color-blue));
	font-weight: 600;
	margin-right: 8px;
}
.hohUpdateErrorText{
	color: rgb(var(--color-red));
	margin-right: 8px;
}
.hohUpdateBadge{
	display: inline-block;
	padding: 1px 6px;
	margin-right: 8px;
	border-radius: 3px;
	font-size: 1.1rem;
	font-weight: 600;
	background: rgba(var(--color-peach), .2);
	color: rgb(var(--color-peach));
}
.hohUpdateBanner{
	position: fixed;
	right: 18px;
	bottom: 18px;
	z-index: 9999;
	max-width: 340px;
	background: rgb(var(--color-foreground));
	color: rgb(var(--color-text));
	border: 1px solid rgba(var(--color-blue), .45);
	border-radius: 6px;
	padding: 12px 14px;
	box-shadow: 0 6px 24px rgba(var(--color-shadow), .35);
}
.hohUpdateBannerHeader{
	display: flex;
	align-items: center;
	flex-wrap: wrap;
}
.hohUpdateBannerTitle{
	font-size: 1.4rem;
	margin-right: 8px;
}
.hohUpdateBannerSub{
	font-size: 1.2rem;
	color: rgb(var(--color-text-lighter));
	margin-top: 3px;
}
.hohUpdateBannerActions{
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	margin-top: 10px;
}
.hohUpdatePrimaryBtn,
.hohUpdateSecondaryBtn{
	margin: 0 8px 0 0 !important;
	padding: 5px 10px !important;
	font-size: 1.2rem !important;
	text-decoration: none !important;
}
.hohUpdateSecondaryBtn{
	background: rgb(var(--color-background)) !important;
	color: rgb(var(--color-text-lighter)) !important;
}
.hohUpdateSecondaryBtn:hover{
	color: rgb(var(--color-text)) !important;
}
@media (max-width: 760px){
	.hohUpdateBanner{
		left: 12px;
		right: 12px;
		bottom: 12px;
		max-width: none;
	}
}
`
	});

	exportModule({
		id: "updateIncludePrerelease",
		description: "$updateIncludePrerelease_description",
		extendedDescription: "$updateIncludePrerelease_extendedDescription",
		isDefault: false,
		importance: 0,
		categories: ["Script"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "updateShowChangelog",
		description: "$updateShowChangelog_description",
		isDefault: false,
		importance: 0,
		categories: ["Script"],
		isNew: true,
		visible: true
	});

	exportModule({
		id: "apiErrorPause",
		description: "$apiErrorPause_description",
		isDefault: true,
		importance: 0,
		categories: ["Script"],
		isNew: true,
		visible: true
	});

	const checkChangelogOnUpgrade = function(){
		let lastSeen = null;
		try{
			lastSeen = localStorage.getItem(LAST_VERSION_KEY);
			if(!lastSeen){
				localStorage.setItem(LAST_VERSION_KEY,scriptInfo.version);
				return
			}
			if(lastSeen === scriptInfo.version){
				return
			}
			localStorage.setItem(LAST_VERSION_KEY,scriptInfo.version)
		}
		catch(e){
			return
		}
		if(!useScripts.updateShowChangelog){
			return
		}
		fetchReleases()
			.then(releases => {
				const matching = Array.isArray(releases)
					? releases.map(normalizeRelease).find(r => r && compareVersions(r.version,scriptInfo.version) === 0)
					: null;
				if(matching){
					showReleaseNotesModal(matching)
				}
				else{
					showReleaseNotesModal({
						tagName: "v" + scriptInfo.version,
						name: "Automail v" + scriptInfo.version,
						version: scriptInfo.version,
						prerelease: String(scriptInfo.version).indexOf("-") !== -1,
						body: translate("$update_changelogUpdated",[lastSeen,scriptInfo.version]),
						htmlUrl: scriptInfo.repo + "/releases"
					})
				}
			})
			.catch(() => {
				// ignore offline changelog fetch errors
			})
	};

	const runBackgroundUpdateCheck = function(){
		if(!useScripts.updateChecker){
			return
		}
		checkForUpdates(false).then(result => {
			if(result && !result.error){
				showUpdateBanner(result.latestRelease)
			}
		})
	};

	if(!startupScheduled){
		startupScheduled = true;
		setTimeout(() => {
			checkChangelogOnUpgrade();
			runBackgroundUpdateCheck()
		},1500);
		setInterval(runBackgroundUpdateCheck,POLL_INTERVAL_MS);
		document.addEventListener("visibilitychange",() => {
			if(document.visibilityState === "visible"){
				runBackgroundUpdateCheck()
			}
		})
	}
})();
