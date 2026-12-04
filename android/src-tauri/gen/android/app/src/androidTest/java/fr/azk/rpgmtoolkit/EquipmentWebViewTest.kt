package fr.azk.rpgmtoolkit

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class EquipmentWebViewTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()

    private class GameOptions(private val file: File) {
        @JavascriptInterface fun save(json: String) = file.writeText(json)
        @JavascriptInterface fun load(): String = file.readText().ifEmpty { "{}" }
    }

    @SuppressLint("SetJavaScriptEnabled", "AddJavascriptInterface")
    private fun withGame(origin: String, options: File? = null, play: ((String) -> String) -> Unit) {
        val context = instrumentation.targetContext
        val fixture = instrumentation.context.assets.open("fixture.js").bufferedReader().use { it.readText() }
        val module = context.assets.open("wolf/toolkit.js").bufferedReader().use { it.readText() }
        val intent = Intent(context, Activity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val activity = instrumentation.startActivitySync(intent)
        val ready = CountDownLatch(1)
        lateinit var view: WebView
        instrumentation.runOnMainSync {
            view = WebView(activity).apply {
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                if (options != null) addJavascriptInterface(GameOptions(options), "GameOptions")
                webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView, url: String) { ready.countDown() }
                }
            }
            activity.addContentView(view, ViewGroup.LayoutParams(-1, -1))
            view.loadDataWithBaseURL(origin, "<html><body><span id='ticks'></span></body></html>", "text/html", "UTF-8", null)
        }
        try {
            assertTrue("WebView did not load the fixture", ready.await(45, TimeUnit.SECONDS))
            fun run(script: String): String {
                val done = CountDownLatch(1)
                var result = ""
                instrumentation.runOnMainSync { view.evaluateJavascript(script) { result = it; done.countDown() } }
                assertTrue("WebView did not finish evaluating the script", done.await(20, TimeUnit.SECONDS))
                return result
            }
            run(fixture)
            if (options != null) run("window.ConfigManager={applyData:function(c){this.volume=c.volume||80},makeData:function(){return {volume:this.volume}},save:function(){GameOptions.save(JSON.stringify(this.makeData()))}}")
            run(module)
            if (options != null) run("ConfigManager.applyData(JSON.parse(GameOptions.load()))")
            run("SceneManager.updateScene(); RPGMToolkit.open();")
            play(::run)
        } finally {
            instrumentation.runOnMainSync {
                (view.parent as? ViewGroup)?.removeView(view)
                view.destroy()
                activity.finish()
            }
        }
    }

    @Test fun pinnedTeleportSurvivesRelaunchAndCanBeRemoved() {
        val options = File.createTempFile("toolkit-shortcuts", ".json", instrumentation.targetContext.cacheDir)
        val settings = "document.querySelector('[data-action=tool-settings]').click()"
        val pin = "document.querySelector('[data-shortcut=teleport]').click()"
        val outside = "RPGMToolkit.close(); SceneManager.updateScene()"
        try {
            withGame("http://127.0.0.1:6201/", options) { run ->
                run(settings); run(pin); run(outside)
                assertEquals("true", run("!!document.querySelector('[data-launch-mode=teleport]')"))
            }
            withGame("http://127.0.0.1:6202/", options) { run ->
                run(outside)
                run("document.querySelector('[data-launch-mode=teleport]').click()")
                assertEquals("true", run("!!document.querySelector('#rt-places')"))
                run("document.querySelector('[data-action=modal-dismiss]').click()")
                run(settings); run(pin); run(outside)
                assertEquals("false", run("!!document.querySelector('[data-launch-mode=teleport]')"))
            }
        } finally { options.delete() }
    }

    @Test fun packagedToolkitEquipsAndReturnsAnItem() {
        withGame("https://fixture.invalid/") { run ->
            run("document.querySelector('[data-action=tool-equipment]').click()")
            assertEquals("true", run("!!document.querySelector('#rt-gear-slot')"))
            run("document.querySelector('[data-action=gear-create]').click()")
            val balance = "[\$gameActors.actor(1).equips()[0]?.id || 0, \$gameParty.numItems(\$dataWeapons[2])]"
            assertEquals("[2,0]", run(balance))
            run("document.querySelector('[data-action=gear-remove]').click()")
            assertEquals("[0,1]", run(balance))
            run("document.querySelector('[data-action=gear-wear]').click()")
            run("\$gameActors.actor(1).isEquipChangeOk=()=>false; \$gameActors.actor(1).changeEquip=()=>{}; document.querySelector('#rt-gear-slot').dispatchEvent(new Event('change',{bubbles:true}))")
            assertEquals("true",run("document.querySelector('[data-action=gear-remove]').disabled"))
            run("document.querySelector('[data-action=gear-force-remove]').click()")
            assertEquals("[0,1]", run(balance))
            run("document.querySelector('[data-action=modal-dismiss]').click()")
            assertEquals("true", run("RPGMToolkit.isOpen()"))
        }
    }

    @Test fun newLauncherPortRestoresTranslationsAndDestinations() {
        val options = File.createTempFile("toolkit-game", ".json", instrumentation.targetContext.cacheDir)
        val openVariable = "document.querySelector('[data-action=tool-editors]').click(); document.querySelector('#rt-category').value='variables'; document.querySelector('#rt-category').dispatchEvent(new Event('change',{bubbles:true})); document.querySelector('.rt-row [data-action=select]').click()"
        val back = "document.querySelector('[data-action=modal-dismiss]').click()"
        val teleport = "document.querySelector('[data-action=tool-teleport]').click()"
        try {
            withGame("http://127.0.0.1:4271/", options) { run ->
                run(teleport)
                run("document.querySelector('#rt-place-name').value='Port QA'; document.querySelector('[data-form=tool-save-place] button').click()")
                run(back)
                run(openVariable)
                run("document.querySelector('#rt-alias').value='Quest QA'; document.querySelector('[data-form=alias] button').click()")
                assertTrue(options.readText().contains("Quest QA"))
            }
            withGame("http://127.0.0.1:5693/", options) { run ->
                run(teleport)
                assertEquals("true",run("document.querySelector('#rt-places').textContent.includes('Port QA')"))
                run(back)
                run(openVariable)
                assertEquals("\"Quest QA\"",run("document.querySelector('#rt-alias').value"))
            }
        } finally {
            options.delete()
        }
    }
}
