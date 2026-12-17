# Wazuh dashboard 4.14.11 with the forked "wazuh" main plugin (AI Agents menu).
# Build context must contain wazuh.zip (output of `yarn build` in plugins/main).
ARG BASE=wazuh/wazuh-dashboard:4.14.11
FROM ${BASE}
COPY wazuh.zip /tmp/wazuh.zip
RUN /usr/share/wazuh-dashboard/bin/opensearch-dashboards-plugin remove wazuh \
 && /usr/share/wazuh-dashboard/bin/opensearch-dashboards-plugin install file:///tmp/wazuh.zip \
 && rm -f /tmp/wazuh.zip
