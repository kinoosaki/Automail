SHELL := /bin/bash
EXECUTABLES = sed rm mkdir date zip m4 cp cat
K := $(foreach exec,$(EXECUTABLES),\
	$(if $(shell which $(exec)),some string,$(error "Could not find the dependency '$(exec)'. If you are unable to install it, there are complete builds of KinoList at https://github.com/kinoosaki/KinoList/releases")))

.PHONY: all pre-build post-build clean

all: pre-build build build/kinolist.user.js build/firefox_addon.zip post-build

pre-build:
	rm -f build/userModules.js

build/kinolist.user.js: kinolist.m4 settings.js alias.js polyfills.js conditionalStyles.js utilities.js purify.js graphql.js cache.js localisation.js controller.js build/userModules.js HOWTO.js $(wildcard css/*.css utilities/*.js queries/*.js data/*.json data/languages/*.json)
	m4 --prefix-builtins kinolist.m4 > build/kinolist.user.js
	date +"%s" | sed 's_^_//KinoList built at _' >> build/kinolist.user.js

# build/boneless.js: boneless.m4 settings.js alias.js css/global.css conditionalStyles.js utilities.js purify.js graphql.js localisation.js controller.js build/userModules.js HOWTO.js
#	m4 --prefix-builtins boneless.m4 > build/boneless.js
#	sed -i 's/KinoList/Boneless/' build/boneless.js
#	sed -i 's/kinolist/boneless/' build/boneless.js
#	date +"%s" | sed 's_^_//Boneless built at _' >> build/boneless.js

build/userModules.js: $(wildcard modules/*)
	for module in modules/*; do\
	    echo "//begin $$module";\
	    cat "$$module";\
	    echo "//end $$module";\
	done > build/userModules.js

build:
	mkdir -p build

build/firefox_addon.zip: build/kinolist.user.js ../icons manifest.json
	$(info )
	$(info Creating Firefox addon)
	cd build && cp -rp ../../icons/ icons/ && cp -p ../manifest.json . && cp -p kinolist.user.js kinolist.js && \
	zip -FS firefox_addon.zip -r kinolist.js icons/ manifest.json && rm -fr icons manifest.json kinolist.js

clean:
	rm -rf build

post-build:
	$(info )
	$(info KinoList build completed)
	$(info The compiled script is in /src/build/)
