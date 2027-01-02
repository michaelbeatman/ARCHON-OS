plugins {
    id("com.android.application")
}

val releaseKeystorePath = System.getenv("ARCHON_ANDROID_KEYSTORE_PATH")?.trim().orEmpty()
val releaseKeystorePassword = System.getenv("ARCHON_ANDROID_KEYSTORE_PASSWORD")?.trim().orEmpty()
val releaseKeyAlias = System.getenv("ARCHON_ANDROID_KEY_ALIAS")?.trim().orEmpty()
val releaseKeyPassword = System.getenv("ARCHON_ANDROID_KEY_PASSWORD")?.trim().orEmpty()
val hasReleaseSigning =
    releaseKeystorePath.isNotEmpty() &&
        releaseKeystorePassword.isNotEmpty() &&
        releaseKeyAlias.isNotEmpty() &&
        releaseKeyPassword.isNotEmpty() &&
        file(releaseKeystorePath).exists()

val envVersionName = System.getenv("ARCHON_ANDROID_VERSION_NAME")?.trim().orEmpty()
val envVersionCode = System.getenv("ARCHON_ANDROID_VERSION_CODE")?.trim()?.toIntOrNull()

android {
    namespace = "de.archon.mobil"
    compileSdk = 36
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = "de.archon.mobil"
        minSdk = 26
        targetSdk = 36
        versionCode = envVersionCode ?: 1
        versionName = if (envVersionName.isNotEmpty()) envVersionName else "0.7.4.6"
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = file(releaseKeystorePath)
                storePassword = releaseKeystorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.18.0")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
}
