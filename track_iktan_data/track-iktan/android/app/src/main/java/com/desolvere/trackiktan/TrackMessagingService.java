package com.desolvere.trackiktan;

import androidx.annotation.NonNull;

import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;

/**
 * Reemplaza al servicio del plugin de push (ver AndroidManifest): primero muestra las notificaciones
 * del espacio compartido de forma nativa —funciona con la app cerrada— y luego deja que el plugin
 * reenvíe el mensaje a la app, que sincroniza si está abierta.
 */
public class TrackMessagingService extends MessagingService {
    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        SharedNotifications.handle(this, remoteMessage.getData());
        super.onMessageReceived(remoteMessage);
    }
}
