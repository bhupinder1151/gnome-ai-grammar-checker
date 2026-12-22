# Ubuntu 24.04 ships GNOME Shell 46, 24.10 has 47, 25.04 has 48, 25.10 has 49,
# 26.04 has 50 and 26.10 has 51.
ARG UBUNTU=24.04
FROM ubuntu:$UBUNTU

# 24.10 has moved to the archive.
ARG UBUNTU
RUN if [ "$UBUNTU" = 24.10 ]; then sed -i -E 's#(archive|security)\.ubuntu\.com#old-releases.ubuntu.com#' /etc/apt/sources.list.d/*; fi

ENV DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8
RUN apt-get update && apt-get install -y --no-install-recommends \
        gnome-shell gnome-shell-common gnome-shell-extension-prefs gjs \
        dbus dbus-x11 dbus-daemon gnome-keyring libsecret-tools \
        gir1.2-soup-3.0 gir1.2-secret-1 gir1.2-gtk-4.0 gir1.2-adw-1 glib-networking ca-certificates \
        libglib2.0-bin xwayland python3 python3-gi \
        adwaita-icon-theme fonts-ubuntu fonts-dejavu-core librsvg2-common libgl1-mesa-dri \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /tmp/.X11-unix && chmod 1777 /tmp/.X11-unix

# Run as a normal user, as a desktop session would.
RUN useradd -m -u 1234 tester
USER tester
WORKDIR /home/tester
