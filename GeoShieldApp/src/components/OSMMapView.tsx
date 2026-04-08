import React, { useRef, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

interface Location {
  lat: number;
  lng: number;
}

interface OSMMapViewProps {
  realLocation: Location | null;
  protectedLocation: Location | null;
  isProtected: boolean;
  style?: object;
}

export const OSMMapView: React.FC<OSMMapViewProps> = ({
  realLocation,
  protectedLocation,
  isProtected,
  style,
}) => {
  const webViewRef = useRef<WebView>(null);

  // Update markers when locations change
  useEffect(() => {
    if (webViewRef.current && (realLocation || protectedLocation)) {
      const updateScript = `
        if (window.updateMarkers) {
          window.updateMarkers(
            ${realLocation ? JSON.stringify(realLocation) : 'null'},
            ${protectedLocation ? JSON.stringify(protectedLocation) : 'null'},
            ${isProtected}
          );
        }
        true;
      `;
      webViewRef.current.injectJavaScript(updateScript);
    }
  }, [realLocation, protectedLocation, isProtected]);

  const centerLat = protectedLocation?.lat || realLocation?.lat || 12.9716;
  const centerLng = protectedLocation?.lng || realLocation?.lng || 77.5946;

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
      <style>
        * { margin: 0; padding: 0; }
        html, body, #map { width: 100%; height: 100%; }
      </style>
    </head>
    <body>
      <div id="map"></div>
      <script>
        // Initialize map
        var map = L.map('map', {
          zoomControl: true,
          attributionControl: true
        }).setView([${centerLat}, ${centerLng}], 15);

        // Add OpenStreetMap tiles
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19
        }).addTo(map);

        // Custom icons
        var redIcon = L.divIcon({
          className: 'custom-marker',
          html: '<div style="background-color: #e74c3c; width: 24px; height: 24px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 6px rgba(0,0,0,0.3);"></div>',
          iconSize: [24, 24],
          iconAnchor: [12, 12]
        });

        var blueIcon = L.divIcon({
          className: 'custom-marker',
          html: '<div style="background-color: #007AFF; width: 24px; height: 24px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 6px rgba(0,0,0,0.3);"></div>',
          iconSize: [24, 24],
          iconAnchor: [12, 12]
        });

        // Markers and circle
        var realMarker = null;
        var protectedMarker = null;
        var protectedCircle = null;

        // Function to update markers (called from React Native)
        window.updateMarkers = function(realLoc, protectedLoc, isProtected) {
          // Remove existing markers
          if (realMarker) map.removeLayer(realMarker);
          if (protectedMarker) map.removeLayer(protectedMarker);
          if (protectedCircle) map.removeLayer(protectedCircle);

          // Add real location marker
          if (realLoc) {
            realMarker = L.marker([realLoc.lat, realLoc.lng], { icon: redIcon })
              .addTo(map)
              .bindPopup('Real Location');
          }

          // Add protected location marker and circle
          if (protectedLoc && isProtected) {
            protectedCircle = L.circle([protectedLoc.lat, protectedLoc.lng], {
              radius: 200,
              color: '#007AFF',
              fillColor: '#007AFF',
              fillOpacity: 0.15,
              weight: 2
            }).addTo(map);

            protectedMarker = L.marker([protectedLoc.lat, protectedLoc.lng], { icon: blueIcon })
              .addTo(map)
              .bindPopup('Protected Location');
          }

          // Pan to the protected or real location
          var centerLoc = protectedLoc || realLoc;
          if (centerLoc) {
            map.panTo([centerLoc.lat, centerLoc.lng]);
          }
        };

        // Initial markers
        window.updateMarkers(
          ${realLocation ? JSON.stringify(realLocation) : 'null'},
          ${protectedLocation ? JSON.stringify(protectedLocation) : 'null'},
          ${isProtected}
        );
      </script>
    </body>
    </html>
  `;

  return (
    <View style={[styles.container, style]}>
      <WebView
        ref={webViewRef}
        source={{ html: htmlContent }}
        style={styles.webview}
        scrollEnabled={false}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        originWhitelist={['*']}
        onError={(syntheticEvent) => {
          console.warn('WebView error:', syntheticEvent.nativeEvent);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
    borderRadius: 12,
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});

export default OSMMapView;
