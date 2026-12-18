# Wazuh dashboard 4.14.11 with the forked "wazuh" main plugin (AI Agents menu).
# Build context must contain wazuh.zip (output of `yarn build` in plugins/main).
ARG BASE=wazuh/wazuh-dashboard:4.14.11
FROM ${BASE}
# Owned by the image's runtime user (uid 1000) so it can be removed from sticky /tmp.
COPY --chown=1000:1000 wazuh.zip /tmp/wazuh.zip
RUN /usr/share/wazuh-dashboard/bin/opensearch-dashboards-plugin remove wazuh \
 && /usr/share/wazuh-dashboard/bin/opensearch-dashboards-plugin install file:///tmp/wazuh.zip \
 && rm -f /tmp/wazuh.zip
