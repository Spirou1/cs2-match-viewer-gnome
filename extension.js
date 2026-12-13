/* extension.js
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 2 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';

import { Extension, gettext as _ } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { destroySession } from './src/api.js';
import * as load_matches from './src/match_controller.js';
import * as build_menu from './src/build_menu.js';

const Indicator = GObject.registerClass(
    class Indicator extends PanelMenu.Button {
        _init(extensionInstance, settings) {
            super._init(0.0, _('CS2 Live Matches Viewer'));
            this._extension = extensionInstance;
            this._settings = settings;

            build_menu.buildPanelIndicator(this);
            build_menu.buildMenuBase(this);

            this.mainPage = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL });
            this.detailsPage = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                visible: false,
                style: 'padding: 10px;',
            });

            this.menuBoxLayout.add_child(this.mainPage);
            this.menuBoxLayout.add_child(this.detailsPage);

            build_menu.buildHeader(this);

            const scrollView = new St.ScrollView({
                style: 'max-height: 350px;',
                hscrollbar_policy: St.PolicyType.NEVER,
                vscrollbar_policy: St.PolicyType.AUTOMATIC,
            });

            const scrollContent = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL });

            this.liveCardsContainer = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL });
            this.finishedCardsContainer = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, visible: false });

            scrollContent.add_child(this.liveCardsContainer);
            scrollContent.add_child(this.finishedCardsContainer);

            scrollView.set_child(scrollContent);
            this.mainPage.add_child(scrollView);

            build_menu.buildMainSpinner(this);
            if (this.mainSpinnerContainer) {
                this.mainPage.add_child(this.mainSpinnerContainer);
            }

            build_menu.buildDetailsSection(this);
            this._connectEvents();

            load_matches.loadMatches(this);

            this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 30, () => {
                load_matches.loadMatches(this);
                return GLib.SOURCE_CONTINUE;
            });

        }

        _connectEvents() {
            this._backButtonId = this.backButton.connect('clicked', () => {
                this.mainPage.visible = true;
                this.detailsPage.visible = false;
            });

            if (this.settingsButton) {
                this._settingsButtonId = this.settingsButton.connect('clicked', () => {
                    this._extension.openPreferences();
                });
            }

            if (this._settings) {
                this._settingsChangedId = this._settings.connect('changed', () => {
                    load_matches.loadMatches(this);
                    load_matches.loadFinishedMatches(this, true);
                });
            }

            this._liveTabButtonId = this.liveTabButton.connect('clicked', () => {
                this.liveTabButton.add_style_class_name('tab_button_active');
                this.finishedTabButton.remove_style_class_name('tab_button_active');

                this.liveCardsContainer.visible = true;
                this.finishedCardsContainer.visible = false;
            });

            this._finishedTabButtonId = this.finishedTabButton.connect('clicked', () => {
                this.finishedTabButton.add_style_class_name('tab_button_active');
                this.liveTabButton.remove_style_class_name('tab_button_active');

                this.liveCardsContainer.visible = false;
                this.finishedCardsContainer.visible = true;

                load_matches.loadFinishedMatches(this);
            });
        }

        destroy() {
            if (this._timeoutId) {
                GLib.Source.remove(this._timeoutId);
                this._timeoutId = null;
            }

            if (this._settings && this._settingsChangedId) {
                this._settings.disconnect(this._settingsChangedId);
                this._settingsChangedId = null;
            }

            if (this.backButton && this._backButtonId) {
                this.backButton.disconnect(this._backButtonId);
                this._backButtonId = null;
            }

            if (this.settingsButton && this._settingsButtonId) {
                this.settingsButton.disconnect(this._settingsButtonId);
                this._settingsButtonId = null;
            }

            if (this.liveTabButton && this._liveTabButtonId) {
                this.liveTabButton.disconnect(this._liveTabButtonId);
                this._liveTabButtonId = null;
            }

            if (this.finishedTabButton && this._finishedTabButtonId) {
                this.finishedTabButton.disconnect(this._finishedTabButtonId);
                this._finishedTabButtonId = null;
            }

            super.destroy();
        }

    });

export default class CS2MatchViewerExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._indicator = new Indicator(this, this._settings);
        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    disable() {
        destroySession();
        this._indicator?.destroy();
        this._indicator = null;
        this._settings = null;
    }
}
