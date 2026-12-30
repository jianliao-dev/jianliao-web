import { defineStore } from 'pinia';
import http from '../api/httpRequest.js'
import { RTC_STATE } from "../api/enums.js"

let userLoadPromise = null;
let userLoadGeneration = 0;

export default defineStore('userStore', {
	state: () => {
		return {
			userInfo: {},
			isInRtc: false
		}
	},
	getters: {
		vipPlanCode(state) {
			const userInfo = state.userInfo || {};
			const rawCode = userInfo.vipPlanCode || userInfo.planCode || userInfo.vipPlan || userInfo.vipCode || '';
			return String(rawCode || '').trim().toUpperCase();
		},
		isVipActive() {
			const userInfo = this.userInfo || {};
			if (userInfo.isVip === true || userInfo.isVip === 1) {
				return true;
			}
			const planCode = this.vipPlanCode;
			return !!planCode && planCode !== 'FREE';
		}
	},
	actions: {
		setUserInfo(userInfo) {
			this.userInfo = userInfo
		},
		setInRtc(isInRtc) {
			this.isInRtc = isInRtc;
		},
		clear() {
			userLoadGeneration++;
			userLoadPromise = null;
			this.userInfo = {};
			this.rtcInfo = {
				friend: {},
				mode: "video",
				state: RTC_STATE.FREE
			};
		},
		loadUser() {
			if (userLoadPromise) {
				return userLoadPromise;
			}
			const requestGeneration = userLoadGeneration;
			let pending;
			pending = http({
				url: '/user/self',
				method: 'GET',
				hideErrorMessage: true
			}).then((userInfo) => {
				if (requestGeneration === userLoadGeneration) {
					this.setUserInfo(userInfo);
				}
			}).finally(() => {
				if (userLoadPromise === pending) {
					userLoadPromise = null;
				}
			});
			userLoadPromise = pending;
			return pending;
		}
	}
});
