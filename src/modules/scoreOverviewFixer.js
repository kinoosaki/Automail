function scoreOverviewFixer(tries){
	if(!document.URL.match(/^https:\/\/anilist\.co\/(anime|manga)\//) || (tries || 0) > 25){
		return;
	}
	let overview = document.querySelector(".media .overview");
	if(!overview){
		setTimeout(() => scoreOverviewFixer((tries || 0) + 1),300);
		return;
	}
	let follows = overview.querySelectorAll(".follow");
	if(follows.length){
		follows.forEach(el => {
			scoreColors(el);
		});
	}
	else{
		setTimeout(() => scoreOverviewFixer((tries || 0) + 1),300);
	}
}
