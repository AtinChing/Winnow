/**
 * Generates safari/Winnow.xcodeproj/project.pbxproj for the macOS Safari Web Extension wrapper.
 * Run via: node scripts/generate-safari-xcode.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const projectDir = join(root, 'safari', 'Winnow.xcodeproj');

const ids = {
  project: 'A10000000000000000000001',
  mainGroup: 'A10000000000000000000002',
  products: 'A10000000000000000000003',
  appGroup: 'A10000000000000000000004',
  extGroup: 'A10000000000000000000005',
  app: 'A10000000000000000000010',
  ext: 'A10000000000000000000011',
  appTarget: 'A10000000000000000000020',
  extTarget: 'A10000000000000000000021',
  sourcesApp: 'A10000000000000000000030',
  sourcesExt: 'A10000000000000000000031',
  resourcesApp: 'A10000000000000000000032',
  resourcesExt: 'A10000000000000000000033',
  frameworksExt: 'A10000000000000000000034',
  copyExt: 'A10000000000000000000035',
  appConfigList: 'A10000000000000000000040',
  extConfigList: 'A10000000000000000000041',
  projectConfigList: 'A10000000000000000000042',
  appDebug: 'A10000000000000000000050',
  appRelease: 'A10000000000000000000051',
  extDebug: 'A10000000000000000000052',
  extRelease: 'A10000000000000000000053',
  projectDebug: 'A10000000000000000000054',
  projectRelease: 'A10000000000000000000055',
  winnowAppSwift: 'A10000000000000000000060',
  contentViewSwift: 'A10000000000000000000061',
  assets: 'A10000000000000000000062',
  appEntitlements: 'A10000000000000000000063',
  appInfo: 'A10000000000000000000064',
  handlerSwift: 'A10000000000000000000070',
  extEntitlements: 'A10000000000000000000071',
  extInfo: 'A10000000000000000000072',
  resourcesFolder: 'A10000000000000000000073',
  safariServices: 'A10000000000000000000080',
  containerProxy: 'A10000000000000000000090',
  targetDependency: 'A10000000000000000000091'
};

const pbx = `// !$*UTF8*$!
{
	archiveVersion = 1;
	classes = {
	};
	objectVersion = 56;
	objects = {

/* Begin PBXBuildFile section */
		${ids.winnowAppSwift} /* WinnowApp.swift in Sources */ = {isa = PBXBuildFile; fileRef = ${ids.winnowAppSwift}0 /* WinnowApp.swift */; };
		${ids.contentViewSwift} /* ContentView.swift in Sources */ = {isa = PBXBuildFile; fileRef = ${ids.contentViewSwift}0 /* ContentView.swift */; };
		${ids.assets} /* Assets.xcassets in Resources */ = {isa = PBXBuildFile; fileRef = ${ids.assets}0 /* Assets.xcassets */; };
		${ids.handlerSwift} /* SafariWebExtensionHandler.swift in Sources */ = {isa = PBXBuildFile; fileRef = ${ids.handlerSwift}0 /* SafariWebExtensionHandler.swift */; };
		${ids.resourcesFolder} /* Resources in Resources */ = {isa = PBXBuildFile; fileRef = ${ids.resourcesFolder}0 /* Resources */; };
		${ids.safariServices} /* SafariServices.framework in Frameworks */ = {isa = PBXBuildFile; fileRef = ${ids.safariServices}0 /* SafariServices.framework */; };
		${ids.copyExt}0 /* Winnow Extension.appex in Embed Foundation Extensions */ = {isa = PBXBuildFile; fileRef = ${ids.ext} /* Winnow Extension.appex */; settings = {ATTRIBUTES = (RemoveHeadersOnCopy, ); }; };
/* End PBXBuildFile section */

/* Begin PBXContainerItemProxy section */
		${ids.containerProxy} /* PBXContainerItemProxy */ = {
			isa = PBXContainerItemProxy;
			containerPortal = ${ids.project} /* Project object */;
			proxyType = 1;
			remoteGlobalIDString = ${ids.extTarget};
			remoteInfo = "Winnow Extension";
		};
/* End PBXContainerItemProxy section */

/* Begin PBXCopyFilesBuildPhase section */
		${ids.copyExt} /* Embed Foundation Extensions */ = {
			isa = PBXCopyFilesBuildPhase;
			buildActionMask = 2147483647;
			dstPath = "";
			dstSubfolderSpec = 13;
			files = (
				${ids.copyExt}0 /* Winnow Extension.appex in Embed Foundation Extensions */,
			);
			name = "Embed Foundation Extensions";
			runOnlyForDeploymentPostprocessing = 0;
		};
/* End PBXCopyFilesBuildPhase section */

/* Begin PBXFileReference section */
		${ids.app} /* Winnow.app */ = {isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = Winnow.app; sourceTree = BUILT_PRODUCTS_DIR; };
		${ids.ext} /* Winnow Extension.appex */ = {isa = PBXFileReference; explicitFileType = "wrapper.app-extension"; includeInIndex = 0; path = "Winnow Extension.appex"; sourceTree = BUILT_PRODUCTS_DIR; };
		${ids.winnowAppSwift}0 /* WinnowApp.swift */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = WinnowApp.swift; sourceTree = "<group>"; };
		${ids.contentViewSwift}0 /* ContentView.swift */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = ContentView.swift; sourceTree = "<group>"; };
		${ids.assets}0 /* Assets.xcassets */ = {isa = PBXFileReference; lastKnownFileType = folder.assetcatalog; path = Assets.xcassets; sourceTree = "<group>"; };
		${ids.appEntitlements} /* Winnow.entitlements */ = {isa = PBXFileReference; lastKnownFileType = text.plist.entitlements; path = Winnow.entitlements; sourceTree = "<group>"; };
		${ids.appInfo} /* Info.plist */ = {isa = PBXFileReference; lastKnownFileType = text.plist.xml; path = Info.plist; sourceTree = "<group>"; };
		${ids.handlerSwift}0 /* SafariWebExtensionHandler.swift */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = SafariWebExtensionHandler.swift; sourceTree = "<group>"; };
		${ids.extEntitlements} /* Winnow_Extension.entitlements */ = {isa = PBXFileReference; lastKnownFileType = text.plist.entitlements; path = Winnow_Extension.entitlements; sourceTree = "<group>"; };
		${ids.extInfo} /* Info.plist */ = {isa = PBXFileReference; lastKnownFileType = text.plist.xml; path = Info.plist; sourceTree = "<group>"; };
		${ids.resourcesFolder}0 /* Resources */ = {isa = PBXFileReference; lastKnownFileType = folder; path = Resources; sourceTree = "<group>"; };
		${ids.safariServices}0 /* SafariServices.framework */ = {isa = PBXFileReference; lastKnownFileType = wrapper.framework; name = SafariServices.framework; path = System/Library/Frameworks/SafariServices.framework; sourceTree = SDKROOT; };
/* End PBXFileReference section */

/* Begin PBXFrameworksBuildPhase section */
		${ids.frameworksExt} /* Frameworks */ = {
			isa = PBXFrameworksBuildPhase;
			buildActionMask = 2147483647;
			files = (
				${ids.safariServices} /* SafariServices.framework in Frameworks */,
			);
			runOnlyForDeploymentPostprocessing = 0;
		};
/* End PBXFrameworksBuildPhase section */

/* Begin PBXGroup section */
		${ids.mainGroup} = {
			isa = PBXGroup;
			children = (
				${ids.appGroup} /* Winnow */,
				${ids.extGroup} /* Winnow Extension */,
				${ids.products} /* Products */,
			);
			sourceTree = "<group>";
		};
		${ids.products} /* Products */ = {
			isa = PBXGroup;
			children = (
				${ids.app} /* Winnow.app */,
				${ids.ext} /* Winnow Extension.appex */,
			);
			name = Products;
			sourceTree = "<group>";
		};
		${ids.appGroup} /* Winnow */ = {
			isa = PBXGroup;
			children = (
				${ids.winnowAppSwift}0 /* WinnowApp.swift */,
				${ids.contentViewSwift}0 /* ContentView.swift */,
				${ids.assets}0 /* Assets.xcassets */,
				${ids.appEntitlements} /* Winnow.entitlements */,
				${ids.appInfo} /* Info.plist */,
			);
			path = Winnow;
			sourceTree = "<group>";
		};
		${ids.extGroup} /* Winnow Extension */ = {
			isa = PBXGroup;
			children = (
				${ids.handlerSwift}0 /* SafariWebExtensionHandler.swift */,
				${ids.extEntitlements} /* Winnow_Extension.entitlements */,
				${ids.extInfo} /* Info.plist */,
				${ids.resourcesFolder}0 /* Resources */,
			);
			path = "Winnow Extension";
			sourceTree = "<group>";
		};
/* End PBXGroup section */

/* Begin PBXNativeTarget section */
		${ids.appTarget} /* Winnow */ = {
			isa = PBXNativeTarget;
			buildConfigurationList = ${ids.appConfigList} /* Build configuration list for PBXNativeTarget "Winnow" */;
			buildPhases = (
				${ids.sourcesApp} /* Sources */,
				${ids.resourcesApp} /* Resources */,
				${ids.copyExt} /* Embed Foundation Extensions */,
			);
			buildRules = (
			);
			dependencies = (
				${ids.targetDependency} /* PBXTargetDependency */,
			);
			name = Winnow;
			productName = Winnow;
			productReference = ${ids.app} /* Winnow.app */;
			productType = "com.apple.product-type.application";
		};
		${ids.extTarget} /* Winnow Extension */ = {
			isa = PBXNativeTarget;
			buildConfigurationList = ${ids.extConfigList} /* Build configuration list for PBXNativeTarget "Winnow Extension" */;
			buildPhases = (
				${ids.sourcesExt} /* Sources */,
				${ids.frameworksExt} /* Frameworks */,
				${ids.resourcesExt} /* Resources */,
			);
			buildRules = (
			);
			dependencies = (
			);
			name = "Winnow Extension";
			productName = "Winnow Extension";
			productReference = ${ids.ext} /* Winnow Extension.appex */;
			productType = "com.apple.product-type.app-extension";
		};
/* End PBXNativeTarget section */

/* Begin PBXProject section */
		${ids.project} /* Project object */ = {
			isa = PBXProject;
			attributes = {
				BuildIndependentTargetsInParallel = 1;
				LastSwiftUpdateCheck = 1600;
				LastUpgradeCheck = 1600;
			};
			buildConfigurationList = ${ids.projectConfigList} /* Build configuration list for PBXProject "Winnow" */;
			compatibilityVersion = "Xcode 14.0";
			developmentRegion = en;
			hasScannedForEncodings = 0;
			knownRegions = (
				en,
				Base,
			);
			mainGroup = ${ids.mainGroup};
			productRefGroup = ${ids.products} /* Products */;
			projectDirPath = "";
			projectRoot = "";
			targets = (
				${ids.appTarget} /* Winnow */,
				${ids.extTarget} /* Winnow Extension */,
			);
		};
/* End PBXProject section */

/* Begin PBXResourcesBuildPhase section */
		${ids.resourcesApp} /* Resources */ = {
			isa = PBXResourcesBuildPhase;
			buildActionMask = 2147483647;
			files = (
				${ids.assets} /* Assets.xcassets in Resources */,
			);
			runOnlyForDeploymentPostprocessing = 0;
		};
		${ids.resourcesExt} /* Resources */ = {
			isa = PBXResourcesBuildPhase;
			buildActionMask = 2147483647;
			files = (
				${ids.resourcesFolder} /* Resources in Resources */,
			);
			runOnlyForDeploymentPostprocessing = 0;
		};
/* End PBXResourcesBuildPhase section */

/* Begin PBXSourcesBuildPhase section */
		${ids.sourcesApp} /* Sources */ = {
			isa = PBXSourcesBuildPhase;
			buildActionMask = 2147483647;
			files = (
				${ids.winnowAppSwift} /* WinnowApp.swift in Sources */,
				${ids.contentViewSwift} /* ContentView.swift in Sources */,
			);
			runOnlyForDeploymentPostprocessing = 0;
		};
		${ids.sourcesExt} /* Sources */ = {
			isa = PBXSourcesBuildPhase;
			buildActionMask = 2147483647;
			files = (
				${ids.handlerSwift} /* SafariWebExtensionHandler.swift in Sources */,
			);
			runOnlyForDeploymentPostprocessing = 0;
		};
/* End PBXSourcesBuildPhase section */

/* Begin PBXTargetDependency section */
		${ids.targetDependency} /* PBXTargetDependency */ = {
			isa = PBXTargetDependency;
			target = ${ids.extTarget} /* Winnow Extension */;
			targetProxy = ${ids.containerProxy} /* PBXContainerItemProxy */;
		};
/* End PBXTargetDependency section */

/* Begin XCBuildConfiguration section */
		${ids.projectDebug} /* Debug */ = {
			isa = XCBuildConfiguration;
			buildSettings = {
				ALWAYS_SEARCH_USER_PATHS = NO;
				CLANG_ENABLE_MODULES = YES;
				COPY_PHASE_STRIP = NO;
				DEBUG_INFORMATION_FORMAT = dwarf;
				ENABLE_TESTABILITY = YES;
				GCC_DYNAMIC_NO_PIC = NO;
				MACOSX_DEPLOYMENT_TARGET = 13.0;
				ONLY_ACTIVE_ARCH = YES;
				SDKROOT = macosx;
				SWIFT_ACTIVE_COMPILATION_CONDITIONS = DEBUG;
				SWIFT_OPTIMIZATION_LEVEL = "-Onone";
			};
			name = Debug;
		};
		${ids.projectRelease} /* Release */ = {
			isa = XCBuildConfiguration;
			buildSettings = {
				ALWAYS_SEARCH_USER_PATHS = NO;
				CLANG_ENABLE_MODULES = YES;
				COPY_PHASE_STRIP = NO;
				DEBUG_INFORMATION_FORMAT = "dwarf-with-dsym";
				MACOSX_DEPLOYMENT_TARGET = 13.0;
				SDKROOT = macosx;
				SWIFT_COMPILATION_MODE = wholemodule;
			};
			name = Release;
		};
		${ids.appDebug} /* Debug */ = {
			isa = XCBuildConfiguration;
			buildSettings = {
				ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;
				CODE_SIGN_ENTITLEMENTS = Winnow/Winnow.entitlements;
				CODE_SIGN_STYLE = Automatic;
				COMBINE_HIDPI_IMAGES = YES;
				CURRENT_PROJECT_VERSION = 1;
				ENABLE_HARDENED_RUNTIME = YES;
				GENERATE_INFOPLIST_FILE = NO;
				INFOPLIST_FILE = Winnow/Info.plist;
				LD_RUNPATH_SEARCH_PATHS = (
					"$(inherited)",
					"@executable_path/../Frameworks",
				);
				MARKETING_VERSION = 1.1.0;
				PRODUCT_BUNDLE_IDENTIFIER = com.winnow.app;
				PRODUCT_NAME = "$(TARGET_NAME)";
				SWIFT_EMIT_LOC_STRINGS = YES;
				SWIFT_VERSION = 5.0;
			};
			name = Debug;
		};
		${ids.appRelease} /* Release */ = {
			isa = XCBuildConfiguration;
			buildSettings = {
				ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;
				CODE_SIGN_ENTITLEMENTS = Winnow/Winnow.entitlements;
				CODE_SIGN_STYLE = Automatic;
				COMBINE_HIDPI_IMAGES = YES;
				CURRENT_PROJECT_VERSION = 1;
				ENABLE_HARDENED_RUNTIME = YES;
				GENERATE_INFOPLIST_FILE = NO;
				INFOPLIST_FILE = Winnow/Info.plist;
				LD_RUNPATH_SEARCH_PATHS = (
					"$(inherited)",
					"@executable_path/../Frameworks",
				);
				MARKETING_VERSION = 1.1.0;
				PRODUCT_BUNDLE_IDENTIFIER = com.winnow.app;
				PRODUCT_NAME = "$(TARGET_NAME)";
				SWIFT_EMIT_LOC_STRINGS = YES;
				SWIFT_VERSION = 5.0;
			};
			name = Release;
		};
		${ids.extDebug} /* Debug */ = {
			isa = XCBuildConfiguration;
			buildSettings = {
				CODE_SIGN_ENTITLEMENTS = "Winnow Extension/Winnow_Extension.entitlements";
				CODE_SIGN_STYLE = Automatic;
				CURRENT_PROJECT_VERSION = 1;
				ENABLE_HARDENED_RUNTIME = YES;
				GENERATE_INFOPLIST_FILE = NO;
				INFOPLIST_FILE = "Winnow Extension/Info.plist";
				LD_RUNPATH_SEARCH_PATHS = (
					"$(inherited)",
					"@executable_path/../Frameworks",
					"@executable_path/../../../../Frameworks",
				);
				MARKETING_VERSION = 1.1.0;
				PRODUCT_BUNDLE_IDENTIFIER = com.winnow.app.extension;
				PRODUCT_NAME = "$(TARGET_NAME)";
				SKIP_INSTALL = YES;
				SWIFT_EMIT_LOC_STRINGS = YES;
				SWIFT_VERSION = 5.0;
			};
			name = Debug;
		};
		${ids.extRelease} /* Release */ = {
			isa = XCBuildConfiguration;
			buildSettings = {
				CODE_SIGN_ENTITLEMENTS = "Winnow Extension/Winnow_Extension.entitlements";
				CODE_SIGN_STYLE = Automatic;
				CURRENT_PROJECT_VERSION = 1;
				ENABLE_HARDENED_RUNTIME = YES;
				GENERATE_INFOPLIST_FILE = NO;
				INFOPLIST_FILE = "Winnow Extension/Info.plist";
				LD_RUNPATH_SEARCH_PATHS = (
					"$(inherited)",
					"@executable_path/../Frameworks",
					"@executable_path/../../../../Frameworks",
				);
				MARKETING_VERSION = 1.1.0;
				PRODUCT_BUNDLE_IDENTIFIER = com.winnow.app.extension;
				PRODUCT_NAME = "$(TARGET_NAME)";
				SKIP_INSTALL = YES;
				SWIFT_EMIT_LOC_STRINGS = YES;
				SWIFT_VERSION = 5.0;
			};
			name = Release;
		};
/* End XCBuildConfiguration section */

/* Begin XCConfigurationList section */
		${ids.projectConfigList} /* Build configuration list for PBXProject "Winnow" */ = {
			isa = XCConfigurationList;
			buildConfigurations = (
				${ids.projectDebug} /* Debug */,
				${ids.projectRelease} /* Release */,
			);
			defaultConfigurationIsVisible = 0;
			defaultConfigurationName = Release;
		};
		${ids.appConfigList} /* Build configuration list for PBXNativeTarget "Winnow" */ = {
			isa = XCConfigurationList;
			buildConfigurations = (
				${ids.appDebug} /* Debug */,
				${ids.appRelease} /* Release */,
			);
			defaultConfigurationIsVisible = 0;
			defaultConfigurationName = Release;
		};
		${ids.extConfigList} /* Build configuration list for PBXNativeTarget "Winnow Extension" */ = {
			isa = XCConfigurationList;
			buildConfigurations = (
				${ids.extDebug} /* Debug */,
				${ids.extRelease} /* Release */,
			);
			defaultConfigurationIsVisible = 0;
			defaultConfigurationName = Release;
		};
/* End XCConfigurationList section */
	};
	rootObject = ${ids.project} /* Project object */;
}
`;

await mkdir(projectDir, { recursive: true });
await writeFile(join(projectDir, 'project.pbxproj'), pbx);
console.log(`Wrote ${join(projectDir, 'project.pbxproj')}`);
