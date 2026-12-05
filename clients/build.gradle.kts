// Android Studio asks each module for this task. Gradle only creates it on the root project.
subprojects {
    tasks.register("prepareKotlinBuildScriptModel") {
        dependsOn(rootProject.tasks.named("prepareKotlinBuildScriptModel"))
    }
}
