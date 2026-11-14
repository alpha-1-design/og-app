package com.og.library;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Device biometric gate for the app lock. Uses androidx.biometric so the system
 * prompt (fingerprint / face / device credential fallback per device) is shown
 * instead of a silent failure.
 */
@CapacitorPlugin(name = "Biometric")
public class BiometricPlugin extends Plugin {
    private static final int AUTHENTICATORS = BiometricManager.Authenticators.BIOMETRIC_WEAK;

    @PluginMethod
    public void isAvailable(PluginCall call) {
        int status = BiometricManager.from(getContext()).canAuthenticate(AUTHENTICATORS);
        JSObject result = new JSObject();
        result.put("available", status == BiometricManager.BIOMETRIC_SUCCESS);
        result.put("reason", describe(status));
        call.resolve(result);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        int status = BiometricManager.from(getContext()).canAuthenticate(AUTHENTICATORS);
        if (status != BiometricManager.BIOMETRIC_SUCCESS) {
            JSObject result = new JSObject();
            result.put("success", false);
            result.put("message", describe(status));
            call.resolve(result);
            return;
        }

        if (!(getActivity() instanceof FragmentActivity)) {
            JSObject result = new JSObject();
            result.put("success", false);
            result.put("message", "Biometric unlock is unavailable in this window.");
            call.resolve(result);
            return;
        }

        FragmentActivity activity = (FragmentActivity) getActivity();
        String reason = call.getString("reason", "Unlock OG");
        AtomicBoolean settled = new AtomicBoolean(false);

        activity.runOnUiThread(() -> {
            BiometricPrompt prompt = new BiometricPrompt(
                activity,
                ContextCompat.getMainExecutor(getContext()),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        if (!settled.compareAndSet(false, true)) return;
                        JSObject response = new JSObject();
                        response.put("success", true);
                        call.resolve(response);
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                        if (!settled.compareAndSet(false, true)) return;
                        JSObject response = new JSObject();
                        response.put("success", false);
                        response.put("errorCode", errorCode);
                        response.put("message", errString == null ? "Biometric unlock was cancelled." : errString.toString());
                        call.resolve(response);
                    }

                    @Override
                    public void onAuthenticationFailed() {
                        // A single non-matching attempt; the prompt stays open for another try.
                    }
                }
            );

            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle("Unlock OG")
                .setSubtitle(reason)
                .setAllowedAuthenticators(AUTHENTICATORS)
                .setNegativeButtonText("Use password")
                .setConfirmationRequired(false)
                .build();

            try {
                prompt.authenticate(info);
            } catch (RuntimeException exception) {
                if (!settled.compareAndSet(false, true)) return;
                JSObject response = new JSObject();
                response.put("success", false);
                response.put("message", "The biometric prompt could not open.");
                call.resolve(response);
            }
        });
    }

    private String describe(int status) {
        if (status == BiometricManager.BIOMETRIC_SUCCESS) return "Biometric unlock is ready.";
        if (status == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) return "Add a fingerprint or face in Android settings first.";
        if (status == BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE) return "This device has no biometric sensor.";
        if (status == BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE) return "The biometric sensor is busy right now.";
        return "Biometric unlock is unavailable on this device.";
    }
}
