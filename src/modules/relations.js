exportModule({
	id: "relations",
	description: "$relations_description",
	extendedDescription: "$relations_extendedDescription",
	isDefault: true,
	categories: ["Profiles"],
	isNew: true,
	visible: true,
	urlMatch: function(url){
		return /^https:\/\/anilist\.co\/user\/[^/]+\/social/.test(url)
	},
	code: async function(){
		const userMatch = location.pathname.match(/^\/user\/([^/]+)\/social/);
		if(!userMatch){
			return
		}
		const userName = decodeURIComponent(userMatch[1]);
		const userKey = userName.toLowerCase();
		const isOwnProfile = Boolean(whoAmI && userKey === whoAmI.toLowerCase());

		const isActiveSession = function(){
			const currentMatch = location.pathname.match(/^\/user\/([^/]+)\/social/);
			return Boolean(currentMatch && decodeURIComponent(currentMatch[1]).toLowerCase() === userKey)
		};

		const waitForFilterGroup = function(attempts){
			if(!isActiveSession()){
				return Promise.resolve(null)
			}
			const el = document.querySelector(".user-social .filter-group");
			if(el){
				return Promise.resolve(el)
			}
			if(attempts >= 50){
				return Promise.resolve(null)
			}
			return new Promise(resolve => {
				setTimeout(() => {
					resolve(waitForFilterGroup(attempts + 1))
				},200)
			})
		};

		const target = await waitForFilterGroup(0);
		if(!target || !isActiveSession()){
			return
		}

		const hashToTab = {
			"#not-following-you": "followingOnly",
			"#following-only": "followingOnly",
			"#you-dont-follow": "followersOnly",
			"#followers-only": "followersOnly",
			"#mutuals": "mutuals",
			"#shared-following": "sharedFollowing",
			"#shared-followers": "sharedFollowers"
		};

		if(target.dataset.hohRelationsUser === userKey && target.querySelector(".hohRelationsTab")){
			const hashTab = hashToTab[location.hash.toLowerCase()];
			if(hashTab){
				const matchingTab = target.querySelector('.hohRelationsTab[data-tab="' + hashTab + '"]');
				if(matchingTab){
					matchingTab.click()
				}
			}
			return
		}

		target.querySelectorAll(".hohRelationsTab").forEach(tab => tab.remove());
		const socialRoot = target.closest(".user-social") || target.parentNode.parentNode;
		const filtersEl = target.closest(".filters") || target.parentNode;
		socialRoot.querySelectorAll(".hohRelationsPanel").forEach(oldPanel => oldPanel.remove());
		Array.from(socialRoot.children).forEach(node => {
			if(node !== filtersEl && node.style.display === "none"){
				node.style.display = ""
			}
		});
		target.dataset.hohRelationsUser = userKey;

		let targetUserId = null;
		let canonicalName = userName;
		let targetUserPromise = null;
		let myUserId = whoAmIid || null;
		let myUserPromise = null;

		const state = {
			theirFollowing: null,
			theirFollowers: null,
			myFollowing: null,
			myFollowers: null,
			promises: {},
			partial: {},
			progress: {},
			rateLimitWait: {},
			errors: {},
			activeTab: null,
			searchQuery: "",
			sortOrder: "default",
			runToken: 0,
			displayedTab: null,
			displayedUsers: []
		};

		const resolveTargetUser = function(){
			if(targetUserId){
				return Promise.resolve(targetUserId)
			}
			if(targetUserPromise){
				return targetUserPromise
			}
			targetUserPromise = anilistAPI("query($name:String){User(name:$name){id name}}", {
				variables: {name: userName},
				cacheKey: "hohIDlookup" + userKey,
				duration: 5*60*1000,
				auth: true
			}).then(res => {
				if(res && !res.errors && res.data && res.data.User){
					targetUserId = res.data.User.id;
					canonicalName = res.data.User.name || userName;
					return targetUserId
				}
				return null
			}).finally(() => {
				targetUserPromise = null
			});
			return targetUserPromise
		};

		const resolveMyUserId = function(){
			if(myUserId){
				return Promise.resolve(myUserId)
			}
			if(!whoAmI){
				return Promise.resolve(null)
			}
			if(myUserPromise){
				return myUserPromise
			}
			myUserPromise = anilistAPI("query($name:String){User(name:$name){id}}", {
				variables: {name: whoAmI},
				cacheKey: "hohIDlookup" + whoAmI.toLowerCase(),
				duration: 5*60*1000,
				auth: true
			}).then(res => {
				if(res && !res.errors && res.data && res.data.User){
					myUserId = res.data.User.id;
					return myUserId
				}
				return null
			}).finally(() => {
				myUserPromise = null
			});
			return myUserPromise
		};

		// Start resolving target user ID immediately in the background
		resolveTargetUser();

		const panel = create("div","hohRelationsPanel",false,socialRoot);
		panel.style.display = "none";

		const headerEl = create("div","hohRelationsHeader",false,panel);
		const titleRow = create("div","hohRelationsTitleRow",false,headerEl);
		const titleEl = create("h2","hohRelationsTitle",false,titleRow);
		const summaryBadge = create("span","hohRelationsSummary",false,titleRow);
		const subtitleEl = create("p","hohRelationsSubtitle",false,headerEl);

		const controlsEl = create("div","hohRelationsControls",false,headerEl);
		const searchInput = create("input","hohRelationsSearch",false,controlsEl);
		searchInput.type = "search";
		searchInput.placeholder = translate("$relations_filter_placeholder");

		const sortSelect = create("select","hohRelationsSort",false,controlsEl);
		[
			{value: "default", label: translate("$relations_sort_default")},
			{value: "az", label: translate("$relations_sort_az")},
			{value: "za", label: translate("$relations_sort_za")}
		].forEach(opt => {
			const option = create("option",false,opt.label,sortSelect);
			option.value = opt.value
		});

		const refreshBtn = create("button",["button","hohButton","hohRelationsRefresh"],translate("$button_refresh"),controlsEl);
		refreshBtn.type = "button";

		const hintEl = create("p","hohRelationsHint",false,headerEl);
		hintEl.style.display = "none";

		const statusEl = create("div","hohRelationsStatus",false,panel);
		const gridEl = create("div","hohRelationsGrid",false,panel);

		const getNativeContentNodes = function(){
			return Array.from(socialRoot.children).filter(node => node !== filtersEl && node !== panel)
		};

		const contentObserver = new MutationObserver(() => {
			if(!isActiveSession() || !document.body.contains(socialRoot)){
				contentObserver.disconnect();
				return
			}
			if(state.activeTab !== null){
				getNativeContentNodes().forEach(node => {
					if(node.style.display !== "none"){
						node.style.display = "none"
					}
				})
			}
		});
		contentObserver.observe(socialRoot, {childList: true});

		const bindNativeTabs = function(){
			Array.from(target.children).forEach(child => {
				if(child.classList.contains("hohRelationsTab") || child.dataset.hohRelationsNativeBound){
					return
				}
				child.dataset.hohRelationsNativeBound = "true";
				child.addEventListener("click", () => {
					state.activeTab = null;
					target.querySelectorAll(".hohRelationsTab.active").forEach(tab => tab.classList.remove("active"));
					child.classList.add("active");
					panel.style.display = "none";
					getNativeContentNodes().forEach(node => {
						node.style.display = ""
					})
				})
			})
		};
		bindNativeTabs();

		const tabsConfig = {
			followingOnly: {
				label: isOwnProfile ? translate("$relations_not_following_you") : translate("$relations_following_only"),
				tooltip: function(){
					return isOwnProfile
						? translate("$relations_not_following_you_tooltip")
						: translate("$relations_following_only_tooltip",canonicalName)
				},
				first: true,
				visible: true
			},
			followersOnly: {
				label: isOwnProfile ? translate("$relations_you_dont_follow") : translate("$relations_followers_only"),
				tooltip: function(){
					return isOwnProfile
						? translate("$relations_you_dont_follow_tooltip")
						: translate("$relations_followers_only_tooltip",canonicalName)
				},
				first: false,
				visible: true
			},
			mutuals: {
				label: translate("$relations_mutuals"),
				tooltip: function(){
					return translate("$relations_mutuals_tooltip")
				},
				first: false,
				visible: true
			},
			sharedFollowing: {
				label: translate("$relations_shared_following"),
				tooltip: function(){
					return translate("$relations_shared_following_tooltip",canonicalName)
				},
				first: false,
				visible: !isOwnProfile && Boolean(whoAmIid || whoAmI)
			},
			sharedFollowers: {
				label: translate("$relations_shared_followers"),
				tooltip: function(){
					return translate("$relations_shared_followers_tooltip",canonicalName)
				},
				first: false,
				visible: !isOwnProfile && Boolean(whoAmIid || whoAmI)
			}
		};

		const tabElements = {};
		const countElements = {};

		Object.keys(tabsConfig).forEach(tabKey => {
			const cfg = tabsConfig[tabKey];
			const classes = ["hohRelationsTab"];
			if(cfg.first){
				classes.push("hohRelationsFirstTab")
			}
			const tabEl = create("span",classes,cfg.label,target);
			tabEl.dataset.tab = tabKey;
			tabEl.title = cfg.tooltip();
			if(!cfg.visible){
				tabEl.style.display = "none"
			}
			const countEl = create("span","hohCount",false,tabEl);
			tabElements[tabKey] = tabEl;
			countElements[tabKey] = countEl
		});

		const hasAuthBooleans = function(map,field){
			if(!map || !useScripts.accessToken){
				return false
			}
			if(map.size === 0){
				return true
			}
			for(const user of map.values()){
				if(typeof user[field] !== "boolean"){
					return false
				}
			}
			return true
		};

		const getTabUsers = function(tabKey){
			if(tabKey === "followingOnly"){
				if(isOwnProfile && state.theirFollowing && hasAuthBooleans(state.theirFollowing,"isFollower")){
					return Array.from(state.theirFollowing.values()).filter(u => u.isFollower === false)
				}
				if(state.theirFollowing && state.theirFollowers){
					return Array.from(state.theirFollowing.values()).filter(u => !state.theirFollowers.has(u.id))
				}
				return null
			}
			if(tabKey === "followersOnly"){
				if(isOwnProfile && state.theirFollowers && hasAuthBooleans(state.theirFollowers,"isFollowing")){
					return Array.from(state.theirFollowers.values()).filter(u => u.isFollowing === false)
				}
				if(state.theirFollowers && state.theirFollowing){
					return Array.from(state.theirFollowers.values()).filter(u => !state.theirFollowing.has(u.id))
				}
				return null
			}
			if(tabKey === "mutuals"){
				if(isOwnProfile && state.theirFollowing && hasAuthBooleans(state.theirFollowing,"isFollower")){
					return Array.from(state.theirFollowing.values()).filter(u => u.isFollower === true)
				}
				if(isOwnProfile && state.theirFollowers && hasAuthBooleans(state.theirFollowers,"isFollowing")){
					return Array.from(state.theirFollowers.values()).filter(u => u.isFollowing === true)
				}
				if(state.theirFollowing && state.theirFollowers){
					return Array.from(state.theirFollowers.values()).filter(u => state.theirFollowing.has(u.id))
				}
				return null
			}
			if(tabKey === "sharedFollowing"){
				if(state.theirFollowing && state.myFollowing){
					return Array.from(state.theirFollowing.values()).filter(u => state.myFollowing.has(u.id))
				}
				return null
			}
			if(tabKey === "sharedFollowers"){
				if(state.theirFollowers && state.myFollowers){
					return Array.from(state.theirFollowers.values()).filter(u => state.myFollowers.has(u.id))
				}
				return null
			}
			return null
		};

		const updateAllTabCounts = function(){
			Object.keys(tabsConfig).forEach(tabKey => {
				if(!tabsConfig[tabKey].visible){
					return
				}
				const list = getTabUsers(tabKey);
				if(list !== null){
					countElements[tabKey].textContent = list.length
				}
			})
		};

		let renderStatusOnly;
		let renderGrid;
		let activateTab;

		const MAX_RATE_LIMIT_RETRIES = 6;

		const isRateLimitResponse = function(res){
			return Boolean(
				res
				&& res.errors
				&& res.errors.some(err => err.status === 429)
			)
		};

		const getRetryDelayMs = function(attempt){
			if(typeof apiResetLimit !== "undefined" && apiResetLimit){
				const msUntilReset = Math.ceil(apiResetLimit * 1000 - NOW());
				if(msUntilReset > 0){
					return msUntilReset + 1500
				}
			}
			const fallbackSeconds = [20,40,60,60,60,60];
			return fallbackSeconds[Math.min(attempt,fallbackSeconds.length - 1)] * 1000
		};

		const waitForRateLimit = function(datasetKey,delayMs,runToken){
			return new Promise(resolve => {
				let settled = false;
				const retryAt = NOW() + delayMs;
				let timerId = null;
				let tickId = null;

				const finish = function(manual){
					if(settled){
						return
					}
					settled = true;
					clearTimeout(timerId);
					clearInterval(tickId);
					if(state.rateLimitWait[datasetKey] && state.rateLimitWait[datasetKey].runToken === runToken){
						delete state.rateLimitWait[datasetKey]
					}
					if(manual){
						apiResetLimit = undefined
					}
					renderStatusOnly();
					resolve({aborted: !isActiveSession() || runToken !== state.runToken})
				};

				state.rateLimitWait[datasetKey] = {
					retryAt,
					runToken,
					retryNow: function(){
						finish(true)
					},
					cancel: function(){
						if(settled){
							return
						}
						settled = true;
						clearTimeout(timerId);
						clearInterval(tickId);
						if(state.rateLimitWait[datasetKey] && state.rateLimitWait[datasetKey].runToken === runToken){
							delete state.rateLimitWait[datasetKey]
						}
						resolve({aborted: true})
					}
				};

				tickId = setInterval(() => {
					if(!isActiveSession() || runToken !== state.runToken){
						state.rateLimitWait[datasetKey].cancel();
						return
					}
					renderStatusOnly()
				},1000);

				timerId = setTimeout(() => {
					finish(false)
				},delayMs);

				renderStatusOnly()
			})
		};

		const fetchFollowList = function(kind,userId,datasetKey,runToken){
			if(!state.partial[datasetKey]){
				state.partial[datasetKey] = {map: new Map(), nextPage: 1, total: null}
			}
			const partial = state.partial[datasetKey];
			const map = partial.map;
			const includeAuthFields = Boolean(useScripts.accessToken);
			const userFields = includeAuthFields
				? "id name avatar{large} isFollowing isFollower"
				: "id name avatar{large}";
			let retryAttempt = 0;

			const fetchBatch = async function(page){
				if(!isActiveSession() || runToken !== state.runToken){
					return {aborted: true, map}
				}
				const query = `query($id: Int!, $p1: Int!, $p2: Int!, $p3: Int!){
					p1: Page(page: $p1, perPage: 50){
						pageInfo{ total hasNextPage }
						${kind}(userId: $id){
							${userFields}
						}
					}
					p2: Page(page: $p2, perPage: 50){
						pageInfo{ hasNextPage }
						${kind}(userId: $id){
							${userFields}
						}
					}
					p3: Page(page: $p3, perPage: 50){
						pageInfo{ hasNextPage }
						${kind}(userId: $id){
							${userFields}
						}
					}
				}`;
				const res = await anilistAPI(query, {
					variables: {id: userId, p1: page, p2: page + 1, p3: page + 2},
					auth: true
				});
				if(!isActiveSession() || runToken !== state.runToken){
					return {aborted: true, map}
				}
				if(!res || res.errors || !res.data || !res.data.p1){
					const errObj = res && res.errors && res.errors[0];
					const isRateLimit = isRateLimitResponse(res);
					if(isRateLimit && retryAttempt < MAX_RATE_LIMIT_RETRIES){
						const delayMs = getRetryDelayMs(retryAttempt);
						retryAttempt++;
						const waitResult = await waitForRateLimit(datasetKey,delayMs,runToken);
						if(waitResult.aborted){
							return {aborted: true, map}
						}
						return fetchBatch(page)
					}
					return {
						aborted: false,
						error: isRateLimit
							? translate("$relations_error_rateLimit")
							: (errObj && errObj.message) || translate("$relations_error_generic"),
						map
					}
				}
				retryAttempt = 0;
				const p1 = res.data.p1;
				const p2 = res.data.p2;
				const p3 = res.data.p3;
				if(p1.pageInfo && typeof p1.pageInfo.total === "number"){
					partial.total = p1.pageInfo.total
				}
				const items1 = p1[kind] || [];
				const items2 = (p2 && p2[kind]) || [];
				const items3 = (p3 && p3[kind]) || [];
				items1.concat(items2,items3).forEach(u => {
					if(u && u.id){
						map.set(u.id,u)
					}
				});
				partial.nextPage = page + 3;
				state.progress[datasetKey] = {loaded: map.size, total: partial.total};
				renderStatusOnly();

				const p1HasNext = Boolean(p1.pageInfo && p1.pageInfo.hasNextPage);
				const p2HasNext = Boolean(p2 && p2.pageInfo && p2.pageInfo.hasNextPage);
				const p3HasNext = Boolean(p3 && p3.pageInfo && p3.pageInfo.hasNextPage);
				if(!p1HasNext || !p2HasNext || !p3HasNext || items3.length === 0){
					delete state.partial[datasetKey];
					return {aborted: false, error: null, map}
				}
				await new Promise(resolve => {
					setTimeout(resolve,300)
				});
				return fetchBatch(page + 3)
			};

			return fetchBatch(partial.nextPage)
		};

		const ensureDataset = function(datasetKey){
			if(state[datasetKey]){
				return Promise.resolve({error: null, map: state[datasetKey]})
			}
			if(state.promises[datasetKey]){
				return state.promises[datasetKey]
			}
			const isMine = datasetKey === "myFollowing" || datasetKey === "myFollowers";
			const kind = (datasetKey === "theirFollowing" || datasetKey === "myFollowing") ? "following" : "followers";
			const runToken = state.runToken;

			state.errors[datasetKey] = null;
			state.progress[datasetKey] = {loaded: 0, total: null};

			let promise;
			promise = (async function(){
				const uid = isMine ? await resolveMyUserId() : await resolveTargetUser();
				if(!isActiveSession() || runToken !== state.runToken){
					return {aborted: true}
				}
				if(!uid){
					const errMsg = translate("$relations_error_user");
					state.errors[datasetKey] = errMsg;
					if(state.promises[datasetKey] === promise){
						delete state.promises[datasetKey]
					}
					return {error: errMsg}
				}
				const result = await fetchFollowList(kind,uid,datasetKey,runToken);
				if(result.aborted){
					if(state.promises[datasetKey] === promise){
						delete state.promises[datasetKey]
					}
					return result
				}
				if(result.error){
					state.errors[datasetKey] = result.error;
					if(state.promises[datasetKey] === promise){
						delete state.promises[datasetKey]
					}
					return result
				}
				state[datasetKey] = result.map;
				if(isOwnProfile && datasetKey === "theirFollowing"){
					state.myFollowing = result.map
				}
				if(isOwnProfile && datasetKey === "theirFollowers"){
					state.myFollowers = result.map
				}
				if(state.promises[datasetKey] === promise){
					delete state.promises[datasetKey]
				}
				return {error: null, map: result.map}
			})();

			state.promises[datasetKey] = promise;
			return promise
		};

		const getRequiredDatasets = function(tabKey){
			if(tabKey === "followingOnly"){
				if(isOwnProfile && useScripts.accessToken){
					return ["theirFollowing"]
				}
				return ["theirFollowing","theirFollowers"]
			}
			if(tabKey === "followersOnly"){
				if(isOwnProfile && useScripts.accessToken){
					return ["theirFollowers"]
				}
				return ["theirFollowers","theirFollowing"]
			}
			if(tabKey === "mutuals"){
				if(isOwnProfile && useScripts.accessToken){
					if(state.theirFollowers){
						return ["theirFollowers"]
					}
					return ["theirFollowing"]
				}
				return ["theirFollowing","theirFollowers"]
			}
			if(tabKey === "sharedFollowing"){
				return ["theirFollowing","myFollowing"]
			}
			if(tabKey === "sharedFollowers"){
				return ["theirFollowers","myFollowers"]
			}
			return []
		};

		const syncFollowStateAcrossMaps = function(user,nowFollowing){
			user.isFollowing = nowFollowing;
			const updateMap = function(map,shouldExist){
				if(!map){
					return
				}
				if(shouldExist){
					const existing = map.get(user.id);
					if(existing){
						existing.isFollowing = nowFollowing
					}
					else{
						map.set(user.id,user)
					}
				}
				else{
					map.delete(user.id)
				}
			};
			if(isOwnProfile){
				updateMap(state.theirFollowing,nowFollowing);
				updateMap(state.myFollowing,nowFollowing);
				if(state.theirFollowers && state.theirFollowers.has(user.id)){
					state.theirFollowers.get(user.id).isFollowing = nowFollowing
				}
			}
			else{
				updateMap(state.myFollowing,nowFollowing);
				if(state.theirFollowing && state.theirFollowing.has(user.id)){
					state.theirFollowing.get(user.id).isFollowing = nowFollowing
				}
				if(state.theirFollowers && state.theirFollowers.has(user.id)){
					state.theirFollowers.get(user.id).isFollowing = nowFollowing
				}
			}
		};

		const applyFollowButtonState = function(button,user){
			const following = Boolean(user.isFollowing);
			button.classList.remove("is-following","is-not-following");
			if(following){
				button.classList.add("is-following");
				button.textContent = translate("$relations_button_following");
				button.title = translate("$relations_button_unfollow")
			}
			else{
				button.classList.add("is-not-following");
				const labelKey = (isOwnProfile && state.activeTab === "followersOnly") || user.isFollower
					? "$relations_button_followBack"
					: "$relations_button_follow";
				button.textContent = translate(labelKey);
				button.title = translate(labelKey)
			}
		};

		const toggleButtonsInFlight = new Map();

		const toggleFollowUser = async function(user,button){
			const pendingButton = toggleButtonsInFlight.get(user.id);
			if(pendingButton){
				toggleButtonsInFlight.set(user.id,button);
				button.disabled = true;
				return
			}
			toggleButtonsInFlight.set(user.id,button);
			button.disabled = true;
			const getActiveButton = function(){
				const activeButton = toggleButtonsInFlight.get(user.id);
				return activeButton && document.body.contains(activeButton) ? activeButton : null
			};
			try{
				let res = null;
				for(let retryAttempt = 0; retryAttempt <= MAX_RATE_LIMIT_RETRIES; retryAttempt++){
					//eslint-disable-next-line no-await-in-loop
					res = await anilistAPI(
						"mutation($userId: Int){ToggleFollow(userId: $userId){id name isFollowing}}",
						{
							variables: {userId: user.id},
							auth: true
						}
					);
					if(!isActiveSession()){
						return
					}
					if(!isRateLimitResponse(res) || retryAttempt >= MAX_RATE_LIMIT_RETRIES){
						break
					}
					const delayMs = getRetryDelayMs(retryAttempt);
					const retryAt = NOW() + delayMs;
					let activeButton = getActiveButton();
					if(activeButton){
						activeButton.classList.add("is-retrying")
					}
					while(NOW() < retryAt){
						if(!isActiveSession()){
							return
						}
						activeButton = getActiveButton();
						if(activeButton){
							activeButton.textContent = translate("$relations_button_retrying",[Math.max(1,Math.ceil((retryAt - NOW()) / 1000))])
						}
						//eslint-disable-next-line no-await-in-loop
						await new Promise(resolve => { setTimeout(resolve,1000); })
					}
					activeButton = getActiveButton();
					if(activeButton){
						activeButton.classList.remove("is-retrying");
						applyFollowButtonState(activeButton,user)
					}
				}
				if(!res || res.errors || !res.data || !res.data.ToggleFollow){
					const activeButton = getActiveButton();
					if(activeButton){
						applyFollowButtonState(activeButton,user);
						activeButton.classList.add("is-error");
						setTimeout(() => {
							activeButton.classList.remove("is-error")
						},1500)
					}
					return
				}
				const nowFollowing = Boolean(res.data.ToggleFollow.isFollowing);
				syncFollowStateAcrossMaps(user,nowFollowing);
				const activeTab = state.activeTab;
				const refreshedList = activeTab ? getTabUsers(activeTab) : null;
				if(activeTab && refreshedList !== null){
					state.displayedTab = activeTab;
					state.displayedUsers = refreshedList;
					renderGrid()
				}
				else{
					const activeButton = getActiveButton();
					if(activeButton){
						applyFollowButtonState(activeButton,user)
					}
				}
				updateAllTabCounts();

				const effectiveMyId = whoAmIid || myUserId || (isOwnProfile ? targetUserId : 0);
				if(effectiveMyId){
					apiCache.removeItem("hohFollowingCount" + effectiveMyId)
				}
				apiCache.removeItem("hohFollowersCount" + user.id);

				if(isOwnProfile){
					const followingCountEl = document.getElementById("hohFollowingCount");
					if(followingCountEl && /^\d+$/.test(followingCountEl.textContent.trim())){
						const currentNum = parseInt(followingCountEl.textContent.trim(),10);
						followingCountEl.textContent = Math.max(0,currentNum + (nowFollowing ? 1 : -1))
					}
				}
			}
			finally{
				const activeButton = getActiveButton();
				toggleButtonsInFlight.delete(user.id);
				if(activeButton){
					activeButton.classList.remove("is-retrying");
					activeButton.disabled = false
				}
			}
		};

		const getLoadingText = function(tabKey){
			const datasets = getRequiredDatasets(tabKey);
			const parts = [];
			datasets.forEach(ds => {
				if(state[ds]){
					return
				}
				const label = (ds === "theirFollowing" || ds === "myFollowing")
					? translate("$relations_following_label")
					: translate("$relations_followers_label");
				const prog = state.progress[ds];
				if(prog && prog.total !== null && prog.total > 0){
					parts.push(translate("$relations_loading_progress",[label,prog.loaded,prog.total]))
				}
				else if(prog && prog.loaded > 0){
					parts.push(translate("$relations_loading_count",[label,prog.loaded]))
				}
				else{
					parts.push(translate("$relations_loading",label))
				}
			});
			return parts.join(" · ") || translate("$loading")
		};

		const getFirstError = function(tabKey){
			const datasets = getRequiredDatasets(tabKey);
			for(let i = 0; i < datasets.length; i++){
				if(state.errors[datasets[i]]){
					return state.errors[datasets[i]]
				}
			}
			return null
		};

		const getActiveRateLimitWait = function(tabKey){
			const datasets = getRequiredDatasets(tabKey);
			for(let i = 0; i < datasets.length; i++){
				const waitInfo = state.rateLimitWait[datasets[i]];
				if(waitInfo){
					return {datasetKey: datasets[i], waitInfo}
				}
			}
			return null
		};

		renderStatusOnly = function(){
			if(!state.activeTab){
				return
			}
			const users = getTabUsers(state.activeTab);
			if(users !== null){
				return
			}
			statusEl.textContent = "";
			const errMsg = getFirstError(state.activeTab);
			if(errMsg){
				statusEl.style.display = "";
				const errText = create("span","hohRelationsError",errMsg,statusEl);
				errText.style.marginRight = "10px";
				const retryBtn = create("button",["button","hohButton"],translate("$relations_button_retry"),statusEl);
				retryBtn.type = "button";
				retryBtn.onclick = function(){
					state.errors = {};
					activateTab(state.activeTab,false)
				};
				return
			}
			const rateWait = getActiveRateLimitWait(state.activeTab);
			if(rateWait){
				statusEl.style.display = "";
				const secondsLeft = Math.max(1,Math.ceil((rateWait.waitInfo.retryAt - NOW()) / 1000));
				const prog = state.progress[rateWait.datasetKey];
				let waitMsg;
				if(prog && prog.loaded > 0){
					const progressLabel = (prog.total !== null && prog.total > 0)
						? (prog.loaded + "/" + prog.total)
						: String(prog.loaded);
					waitMsg = translate("$relations_rateLimit_waiting",[progressLabel,secondsLeft])
				}
				else{
					waitMsg = translate("$relations_rateLimit_waiting_noProgress",secondsLeft)
				}
				const waitText = create("span","hohRelationsRateWait",waitMsg,statusEl);
				waitText.style.marginRight = "10px";
				const retryNowBtn = create("button",["button","hohButton"],translate("$relations_button_retryNow"),statusEl);
				retryNowBtn.type = "button";
				retryNowBtn.onclick = function(){
					rateWait.waitInfo.retryNow()
				};
				return
			}
			statusEl.style.display = "";
			statusEl.textContent = getLoadingText(state.activeTab)
		};

		renderGrid = function(){
			if(!state.activeTab){
				return
			}
			const tabKey = state.activeTab;
			const rawList = state.displayedTab === tabKey ? state.displayedUsers : (getTabUsers(tabKey) || []);
			const query = state.searchQuery.trim().toLowerCase();

			let filtered = rawList;
			if(query){
				filtered = rawList.filter(u => (u.name || "").toLowerCase().includes(query))
			}

			const sorted = filtered.slice();
			if(state.sortOrder === "az"){
				sorted.sort((a,b) => (a.name || "").localeCompare(b.name || ""))
			}
			else if(state.sortOrder === "za"){
				sorted.sort((a,b) => (b.name || "").localeCompare(a.name || ""))
			}

			if(query){
				summaryBadge.textContent = translate("$relations_count_filtered",[sorted.length,rawList.length])
			}
			else if(rawList.length === 1){
				summaryBadge.textContent = translate("$relations_count_summary_single")
			}
			else{
				summaryBadge.textContent = translate("$relations_count_summary",rawList.length)
			}

			removeChildren(gridEl);

			if(sorted.length === 0){
				statusEl.style.display = "";
				statusEl.textContent = "";
				if(query){
					statusEl.textContent = translate("$relations_empty_filtered",state.searchQuery.trim())
				}
				else if(isOwnProfile && tabKey === "followingOnly"){
					statusEl.textContent = translate("$relations_empty_notFollowingYou")
				}
				else if(isOwnProfile && tabKey === "followersOnly"){
					statusEl.textContent = translate("$relations_empty_youDontFollow")
				}
				else{
					statusEl.textContent = translate("$relations_empty_generic")
				}
				return
			}

			statusEl.style.display = "none";
			statusEl.textContent = "";

			const fragment = document.createDocumentFragment();
			sorted.forEach(u => {
				const card = create("div","hohRelationsCard",false);
				const userPath = "/user/" + encodeURIComponent(u.name);
				const navigateUser = function(event){
					if(event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1){
						return
					}
					try{
						document.getElementById("app").__vue__._router.push({path: userPath});
						return false
					}
					catch(e){
						return true
					}
				};

				const avatarLink = create("a",["avatar","hohRelationsAvatar"],false,card);
				avatarLink.href = userPath;
				avatarLink.title = u.name;
				avatarLink.onclick = navigateUser;
				const avatarUrl = (u.avatar && u.avatar.large) ? u.avatar.large.replace(/"/g,"%22") : "";
				if(avatarUrl){
					avatarLink.style.backgroundImage = 'url("' + avatarUrl + '")'
				}

				const infoWrap = create("div","hohRelationsInfo",false,card);
				const nameLink = create("a","hohRelationsName",u.name,infoWrap);
				nameLink.href = userPath;
				nameLink.title = u.name;
				nameLink.onclick = navigateUser;

				const selfId = whoAmIid || myUserId || (isOwnProfile ? targetUserId : 0);
				if(!isOwnProfile && useScripts.accessToken && u.isFollower === true && u.id !== selfId){
					create("span","hohRelationsBadge",translate("$relations_follows_you_badge"),infoWrap)
				}

				if(useScripts.accessToken && u.id !== selfId){
					if(typeof u.isFollowing !== "boolean" && isOwnProfile){
						u.isFollowing = tabKey !== "followersOnly"
					}
					if(typeof u.isFollowing === "boolean"){
						const actionBtn = create("button","hohRelationsActionBtn",false,card);
						actionBtn.type = "button";
						applyFollowButtonState(actionBtn,u);
						actionBtn.onmouseenter = function(){
							if(u.isFollowing){
								actionBtn.textContent = translate("$relations_button_unfollow")
							}
						};
						actionBtn.onmouseleave = function(){
							if(u.isFollowing){
								actionBtn.textContent = translate("$relations_button_following")
							}
						};
						actionBtn.onclick = function(event){
							event.preventDefault();
							event.stopPropagation();
							toggleFollowUser(u,actionBtn)
						}
					}
				}

				fragment.appendChild(card)
			});
			gridEl.appendChild(fragment)
		};

		const renderHeaderForTab = function(tabKey){
			const cfg = tabsConfig[tabKey];
			titleEl.textContent = cfg.label;
			subtitleEl.textContent = cfg.tooltip();
			summaryBadge.textContent = "";
			if(isOwnProfile && !useScripts.accessToken){
				hintEl.style.display = "";
				hintEl.textContent = translate("$relations_signin_hint")
			}
			else{
				hintEl.style.display = "none"
			}
		};

		activateTab = async function(tabKey,forceRefresh){
			if(!isActiveSession()){
				return
			}
			const cfg = tabsConfig[tabKey];
			if(!cfg || !cfg.visible){
				return
			}
			state.activeTab = tabKey;
			Array.from(target.children).forEach(child => child.classList.remove("active"));
			tabElements[tabKey].classList.add("active");

			getNativeContentNodes().forEach(node => {
				node.style.display = "none"
			});
			panel.style.display = "";

			if(forceRefresh){
				state.runToken++;
				Object.keys(state.rateLimitWait).forEach(key => {
					if(state.rateLimitWait[key] && state.rateLimitWait[key].cancel){
						state.rateLimitWait[key].cancel()
					}
				});
				state.theirFollowing = null;
				state.theirFollowers = null;
				state.myFollowing = null;
				state.myFollowers = null;
				state.promises = {};
				state.partial = {};
				state.progress = {};
				state.rateLimitWait = {};
				state.errors = {};
				state.displayedTab = null;
				state.displayedUsers = [];
				Object.keys(countElements).forEach(key => {
					countElements[key].textContent = ""
				})
			}

			renderHeaderForTab(tabKey);

			const existingList = getTabUsers(tabKey);
			if(existingList !== null){
				state.displayedTab = tabKey;
				state.displayedUsers = existingList;
				updateAllTabCounts();
				renderGrid();
				return
			}

			removeChildren(gridEl);
			renderStatusOnly();

			const runToken = state.runToken;
			const required = getRequiredDatasets(tabKey);
			await Promise.all(required.map(ds => ensureDataset(ds)));

			if(!isActiveSession() || runToken !== state.runToken){
				return
			}

			// Fallback: if authenticated own-profile query didn't include boolean fields, fetch the other list too
			if(
				isOwnProfile
				&& useScripts.accessToken
				&& (tabKey === "followingOnly" || tabKey === "followersOnly" || tabKey === "mutuals")
				&& getTabUsers(tabKey) === null
				&& !getFirstError(tabKey)
			){
				const fallbackDs = state.theirFollowing ? "theirFollowers" : "theirFollowing";
				await ensureDataset(fallbackDs);
				if(!isActiveSession() || runToken !== state.runToken){
					return
				}
			}

			if(state.activeTab !== tabKey){
				updateAllTabCounts();
				return
			}

			const list = getTabUsers(tabKey);
			if(list === null){
				renderStatusOnly();
				return
			}

			// Re-render header in case canonicalName resolved
			renderHeaderForTab(tabKey);
			state.displayedTab = tabKey;
			state.displayedUsers = list;
			updateAllTabCounts();
			renderGrid()
		};

		Object.keys(tabElements).forEach(tabKey => {
			tabElements[tabKey].addEventListener("click", () => {
				activateTab(tabKey,false)
			})
		});

		searchInput.addEventListener("input", () => {
			state.searchQuery = searchInput.value;
			if(state.activeTab && state.displayedTab === state.activeTab){
				renderGrid()
			}
		});

		sortSelect.addEventListener("change", () => {
			state.sortOrder = sortSelect.value;
			if(state.activeTab && state.displayedTab === state.activeTab){
				renderGrid()
			}
		});

		refreshBtn.addEventListener("click", () => {
			if(state.activeTab){
				activateTab(state.activeTab,true)
			}
		});

		const initialHashTab = hashToTab[location.hash.toLowerCase()];
		if(initialHashTab && tabsConfig[initialHashTab] && tabsConfig[initialHashTab].visible){
			activateTab(initialHashTab,false)
		}
	},
	css: `
.user-social .filter-group span{
	cursor: pointer;
	border-radius: 3px;
	color: rgb(var(--color-text-lighter));
	display: block;
	font-size: 1.4rem;
	margin-bottom: 8px;
	padding: 5px 10px;
}
.user-social .filter-group span.hohRelationsTab{
	padding-right: 44px;
}
.user-social .filter-group span.hohRelationsFirstTab{
	margin-top: 14px;
	border-top: 1px solid rgba(var(--color-text), .12);
	padding-top: 10px;
}
.user-social .filter-group span.hohRelationsFirstTab .hohCount{
	top: 5px;
}
.user-social .filter-group span.active{
	background: rgba(var(--color-foreground), .8);
	color: rgb(var(--color-text));
	font-weight: 500;
}
.hohRelationsPanel{
	min-width: 0;
}
.hohRelationsHeader{
	background: rgb(var(--color-foreground));
	border-radius: 4px;
	padding: 14px 16px;
	margin-bottom: 16px;
}
.hohRelationsTitleRow{
	display: flex;
	align-items: center;
	flex-wrap: wrap;
}
.hohRelationsTitle{
	font-size: 1.7rem;
	font-weight: 700;
	margin: 0 10px 0 0;
	color: rgb(var(--color-text));
}
.hohRelationsSummary{
	font-size: 1.3rem;
	font-weight: 600;
	color: rgb(var(--color-blue));
}
.hohRelationsSubtitle{
	margin: 4px 0 12px 0;
	font-size: 1.3rem;
	color: rgb(var(--color-text-lighter));
}
.hohRelationsControls{
	display: flex;
	flex-wrap: wrap;
	align-items: center;
}
.hohRelationsSearch,
.hohRelationsSort{
	background: rgb(var(--color-background));
	color: rgb(var(--color-text));
	border: none;
	border-radius: 4px;
	padding: 7px 10px;
	font-size: 1.3rem;
	margin-right: 8px;
	margin-bottom: 6px;
}
.hohRelationsSearch{
	flex: 1 1 180px;
	min-width: 140px;
}
.hohRelationsRefresh{
	margin: 0 0 6px 0 !important;
	padding: 7px 14px !important;
	font-size: 1.3rem !important;
}
.hohRelationsHint{
	margin: 6px 0 0 0;
	font-size: 1.2rem;
	color: rgb(var(--color-text-lighter));
}
.hohRelationsStatus{
	background: rgb(var(--color-foreground));
	border-radius: 4px;
	padding: 18px 16px;
	font-size: 1.4rem;
	color: rgb(var(--color-text-lighter));
	display: flex;
	align-items: center;
	flex-wrap: wrap;
}
.hohRelationsStatus .hohButton{
	margin: 0 !important;
}
.hohRelationsRateWait{
	color: rgb(var(--color-peach));
}
.hohRelationsError{
	color: rgb(var(--color-red));
}
.hohRelationsGrid{
	display: grid;
	grid-gap: 14px;
	grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
}
.hohRelationsCard{
	background: rgb(var(--color-foreground));
	border-radius: 4px;
	padding: 8px;
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	min-width: 0;
}
.hohRelationsAvatar{
	display: block;
	width: 100%;
	height: 102px;
	border-radius: 4px;
	background-size: cover;
	background-repeat: no-repeat;
	background-position: 50%;
	background-color: rgb(var(--color-background));
}
.hohRelationsInfo{
	width: 100%;
	margin-top: 7px;
	min-width: 0;
}
.hohRelationsName{
	display: block;
	font-size: 1.3rem;
	font-weight: 600;
	color: rgb(var(--color-text));
	text-decoration: none;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.hohRelationsName:hover{
	color: rgb(var(--color-blue));
}
.hohRelationsBadge{
	display: inline-block;
	margin-top: 4px;
	padding: 1px 6px;
	border-radius: 3px;
	font-size: 1.1rem;
	background: rgba(var(--color-blue), .15);
	color: rgb(var(--color-blue));
}
.hohRelationsActionBtn{
	margin-top: 7px;
	width: 100%;
	border: none;
	border-radius: 4px;
	padding: 5px 8px;
	font-size: 1.2rem;
	font-weight: 600;
	cursor: pointer;
	transition: background-color .15s ease, color .15s ease;
}
.hohRelationsActionBtn.is-not-following{
	background: rgb(var(--color-blue));
	color: rgb(var(--color-white));
}
.hohRelationsActionBtn.is-not-following:hover{
	opacity: .9;
}
.hohRelationsActionBtn.is-following{
	background: rgb(var(--color-background));
	color: rgb(var(--color-text-lighter));
}
.hohRelationsActionBtn.is-following:hover{
	background: rgba(var(--color-red), .15);
	color: rgb(var(--color-red));
}
.hohRelationsActionBtn.is-error{
	background: rgba(var(--color-red), .2);
	color: rgb(var(--color-red));
}
.hohRelationsActionBtn:disabled{
	opacity: .6;
	cursor: wait;
}
.user-social.listView .hohRelationsGrid{
	display: block;
}
.user-social.listView .hohRelationsCard{
	flex-direction: row;
	text-align: left;
	padding: 8px 12px;
	margin-bottom: 6px;
}
.user-social.listView .hohRelationsAvatar{
	width: 44px;
	height: 44px;
	flex-shrink: 0;
	margin-right: 12px;
}
.user-social.listView .hohRelationsInfo{
	flex: 1 1 auto;
	margin-top: 0;
	display: flex;
	align-items: center;
}
.user-social.listView .hohRelationsName{
	font-size: 1.4rem;
}
.user-social.listView .hohRelationsBadge{
	margin-top: 0;
	margin-left: 8px;
	flex-shrink: 0;
}
.user-social.listView .hohRelationsActionBtn{
	margin-top: 0;
	margin-left: 12px;
	width: auto;
	flex-shrink: 0;
	padding: 6px 14px;
}
`
})
