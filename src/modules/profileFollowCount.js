exportModule({
	id: "profileFollowCount",
	description: "$profileFollowCount_description",
	extendedDescription: "$profileFollowCount_extendedDescription",
	isDefault: true,
	categories: ["Profiles"],
	isNew: true,
	visible: true,
	urlMatch: function(url){
		return /^https:\/\/anilist\.co\/user\/[^/]+/.test(url)
	},
	code: async function(){
		const userMatch = location.pathname.match(/^\/user\/([^/]+)/);
		if(!userMatch){
			return
		}
		const userName = decodeURIComponent(userMatch[1]);
		const userKey = userName.toLowerCase();
		const existing = document.querySelector(".user .banner-content .hohProfileFollow");
		if(existing){
			if(existing.dataset.user === userKey){
				return
			}
			existing.remove()
		}

		const waitForBanner = function(attempts){
			const currentMatch = location.pathname.match(/^\/user\/([^/]+)/);
			if(!currentMatch || decodeURIComponent(currentMatch[1]).toLowerCase() !== userKey){
				return Promise.resolve(null)
			}
			const bannerContent = document.querySelector(".user .banner-content");
			if(bannerContent){
				return Promise.resolve(bannerContent)
			}
			if(attempts >= 50){
				return Promise.resolve(null)
			}
			return new Promise(resolve => {
				setTimeout(() => {
					resolve(waitForBanner(attempts + 1))
				},200)
			})
		};

		const formatCount = function(res){
			if(
				res
				&& !res.errors
				&& res.data
				&& res.data.Page
				&& res.data.Page.pageInfo
			){
				return res.data.Page.pageInfo.total
			}
			if(
				res
				&& res.errors
				&& res.errors.some(err => err.status === 429 || err.status === null)
			){
				return null
			}
			return "65536+"
		};

		const selectSocialTab = function(tabIndex,attempts){
			const pathMatch = location.pathname.match(/^\/user\/([^/]+)(\/social)?/);
			if(!pathMatch || decodeURIComponent(pathMatch[1]).toLowerCase() !== userKey){
				return
			}
			if(pathMatch[2]){
				const filterGroup = document.querySelector(".user-social .filter-group");
				if(filterGroup && filterGroup.children[tabIndex]){
					filterGroup.children[tabIndex].click();
					return
				}
			}
			else if(attempts > 5){
				return
			}
			if(attempts < 25){
				setTimeout(() => {
					selectSocialTab(tabIndex,attempts + 1)
				},100)
			}
		};

		const userData = await anilistAPI("query($name:String){User(name:$name){id name}}", {
			variables: {name: userName},
			cacheKey: "hohIDlookup" + userKey,
			duration: 5*60*1000,
			auth: true
		});
		if(!userData || userData.errors || !userData.data || !userData.data.User){
			return
		}

		const userId = userData.data.User.id;
		const canonicalName = userData.data.User.name || userName;
		const followerCacheKey = "hohFollowersCount" + userId;
		const followingCacheKey = "hohFollowingCount" + userId;

		//these two must be separate calls, because they are allowed to fail individually (too many followers)
		const [followerData, followingData, bannerContent] = await Promise.all([
			anilistAPI("query($id:Int!){Page(perPage:1){pageInfo{total} followers(userId:$id){id}}}", {
				variables: {id: userId},
				cacheKey: followerCacheKey,
				duration: 5*60*1000,
				auth: true
			}),
			anilistAPI("query($id:Int!){Page(perPage:1){pageInfo{total} following(userId:$id){id}}}", {
				variables: {id: userId},
				cacheKey: followingCacheKey,
				duration: 5*60*1000,
				auth: true
			}),
			waitForBanner(0)
		]);

		const currentMatch = location.pathname.match(/^\/user\/([^/]+)/);
		if(
			!bannerContent
			|| !currentMatch
			|| decodeURIComponent(currentMatch[1]).toLowerCase() !== userKey
		){
			return
		}

		const stale = bannerContent.querySelector(".hohProfileFollow");
		if(stale){
			if(stale.dataset.user === userKey){
				return
			}
			stale.remove()
		}

		const followersCount = formatCount(followerData);
		const followingCount = formatCount(followingData);
		if(followersCount === null && followingCount === null){
			return
		}

		const container = create("div","hohProfileFollow");
		container.dataset.user = userKey;

		const socialPath = "/user/" + encodeURIComponent(canonicalName) + "/social";

		const createCounterItem = function(count,label,tabIndex,extraClass){
			if(count === null){
				return null
			}
			const link = create("a","hohFollowItem",false,container);
			link.href = socialPath;
			create("span",["hohFollowNumber",extraClass],count,link);
			create("span","hohFollowLabel",label,link);
			link.onclick = function(event){
				if(event.ctrlKey || event.metaKey || event.shiftKey){
					return
				}
				if(/^\/user\/[^/]+\/social/.test(location.pathname)){
					selectSocialTab(tabIndex,0);
					return false
				}
				try{
					document.getElementById("app").__vue__._router.push({path: socialPath});
					selectSocialTab(tabIndex,0);
					return false
				}
				catch(e){
					console.warn("vue routes are outdated!")
				}
			};
			return link
		};

		createCounterItem(followingCount,translate("$filter_following"),1,"hohFollowingNumber");
		createCounterItem(followersCount,translate("$profile_followers"),2,"hohFollowersNumber");

		bannerContent.appendChild(container);

		const followBtn = bannerContent.querySelector(".actions .nav-btn");
		if(followBtn && !followBtn.dataset.hohFollowBound){
			followBtn.dataset.hohFollowBound = "true";
			followBtn.addEventListener("click",() => {
				const beforeText = followBtn.textContent.trim().toLowerCase();
				let delta = 0;
				if(beforeText === "follow"){
					delta = 1
				}
				else if(beforeText === "following" || beforeText === "unfollow"){
					delta = -1
				}
				if(!delta){
					return
				}
				const activeContainer = bannerContent.querySelector(".hohProfileFollow");
				const clickedUserKey = activeContainer ? activeContainer.dataset.user : null;
				if(!clickedUserKey){
					return
				}
				const observer = new MutationObserver(() => {
					const afterText = followBtn.textContent.trim().toLowerCase();
					const toggled = (delta === 1 && (afterText === "following" || afterText === "unfollow"))
						|| (delta === -1 && afterText === "follow");
					if(toggled){
						observer.disconnect();
						const currentContainer = document.querySelector(".user .banner-content .hohProfileFollow");
						if(currentContainer && currentContainer.dataset.user === clickedUserKey){
							const countEl = currentContainer.querySelector(".hohFollowersNumber");
							if(countEl && /^\d+$/.test(countEl.textContent.trim())){
								countEl.textContent = Math.max(0,parseInt(countEl.textContent.trim(),10) + delta)
							}
						}
						checkCache("hohIDlookup" + clickedUserKey).then(cachedUser => {
							if(cachedUser && cachedUser.data && cachedUser.data.User){
								apiCache.removeItem("hohFollowersCount" + cachedUser.data.User.id)
							}
						});
						if(whoAmIid){
							apiCache.removeItem("hohFollowingCount" + whoAmIid)
						}
					}
				});
				observer.observe(followBtn,{childList: true, characterData: true, subtree: true});
				setTimeout(() => {
					observer.disconnect()
				},5000)
			})
		}
	},
	css: `
.user .banner-content .hohProfileFollow{
	display: flex;
	align-items: center;
	flex-shrink: 0;
	height: 35px;
	margin-bottom: 16px;
	margin-left: 12px;
	padding: 0 12px;
	border-radius: 3px;
	background: rgba(var(--color-overlay), 0.7);
	color: rgb(var(--color-text-bright));
	font-size: 1.3rem;
	white-space: nowrap;
	z-index: 1;
}
.user .banner-content .name-wrapper + .hohProfileFollow{
	margin-left: auto;
}
.user .banner-content .hohProfileFollow .hohFollowItem{
	display: inline-flex;
	align-items: baseline;
	color: inherit;
	text-decoration: none;
	cursor: pointer;
}
.user .banner-content .hohProfileFollow .hohFollowItem + .hohFollowItem{
	margin-left: 12px;
}
.user .banner-content .hohProfileFollow .hohFollowItem:hover .hohFollowNumber,
.user .banner-content .hohProfileFollow .hohFollowItem:hover .hohFollowLabel{
	color: rgb(var(--color-blue));
}
.user .banner-content .hohProfileFollow .hohFollowNumber{
	font-weight: 700;
	margin-right: 4px;
}
.user .banner-content .hohProfileFollow .hohFollowLabel{
	font-weight: 500;
	opacity: 0.85;
}
@media (max-width: 1040px){
	.user .banner-content{
		position: relative;
	}
	.user .banner-content .hohProfileFollow{
		position: absolute;
		top: 12px;
		right: 0;
		height: auto;
		margin: 0;
		padding: 5px 10px;
		font-size: 1.2rem;
	}
}
`
})
